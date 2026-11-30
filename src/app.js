import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, ensureSchema, verifyPassword, hashPassword } from './db.js';
import { createStore } from './store.js';
import { localFiles, supabaseFiles } from './files.js';
import { stripMetadata } from './image.js';
import { PERAN, authorize, can, punyaWilayahTugas } from './policy.js';
import { seed } from './seed.js';
import {
  HttpError, KELURAHAN, BOUNDS, CENTER, STATUS, MAX_LAPORAN_PER_HARI, MAX_DESKRIPSI, MAX_CATATAN,
  MAX_FOTO_BYTES, MAX_BUKTI, FOTO_JENIS, validateLaporan, validateCatatan, validatePengguna, validateWilayah, validatePasswordBaru, sniffImage, hariWib,
} from './validate.js';

// Hasil `npm run build` (Vite) ada di dist/.
const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const SESSION_TTL_MS = 8 * 3600 * 1000;
const LOGIN_MAX_FAILS = 5;
const LOGIN_WINDOW_MS = 60 * 1000;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff',
};

// Hanya sumber dari origin sendiri; tile peta dari MapTiler (bila ada key) atau OpenStreetMap.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://api.maptiler.com https://tile.openstreetmap.org",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
].join('; ');

const DUMMY = hashPassword('tidak-dipakai');

// Password sementara hasil reset: 12 karakter acak tanpa huruf yang mudah tertukar (0/O, 1/l/I).
const ALFABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const sandiSementara = () => Array.from({ length: 12 }, () => ALFABET[crypto.randomInt(ALFABET.length)]).join('');

// Tile peta. Dengan MAPTILER_KEY memakai MapTiler (terang + gelap); tanpa key memakai tile OpenStreetMap.
// Key tile selalu terlihat di browser; batasi di dashboard MapTiler (Allowed HTTP origins) ke domain aplikasi.
function tileConfig(mapTilerKey) {
  if (/^[A-Za-z0-9_-]{8,64}$/.test(mapTilerKey)) {
    const base = (style) => `https://api.maptiler.com/maps/${style}/256/{z}/{x}/{y}.png?key=${mapTilerKey}`;
    return {
      provider: 'maptiler',
      light: base('streets-v2'),
      dark: base('streets-v2-dark'),
      attribution: '&copy; <a href="https://www.maptiler.com/copyright/">MapTiler</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    };
  }
  const osm = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  return {
    provider: 'osm',
    light: osm,
    dark: osm,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  };
}

export async function createApp({
  databaseUrl, databaseCa, dataDir, uploadDir, supabase, files,
  now = () => new Date(), secureCookies = false, withSeed = false, mapTilerKey = '',
  autoMigrate = true, // false di serverless: skema sudah diterapkan lewat `npm run db:setup`, jangan menjalankan DDL di tiap cold start
  trustProxy = false, // true di Netlify Functions: IP klien dibaca dari header yang dipasang Netlify
}) {
  const tiles = tileConfig(mapTilerKey);
  const db = await openDb({ url: databaseUrl, dataDir, caFile: databaseCa });
  if (autoMigrate) await ensureSchema(db);
  const fileStore = files
    ?? (supabase?.url && supabase?.serviceKey
      ? supabaseFiles({ url: supabase.url, serviceKey: supabase.serviceKey, bucket: supabase.bucket })
      : localFiles(uploadDir));
  const store = createStore(db);
  if (withSeed && (await store.countUsers()) === 0) await seed(db, fileStore, now());

  // Sesi dan pembatas percobaan disimpan di database (bukan memori) supaya berlaku lintas instance/serverless.
  // Di tabel hanya ada hash token; token asli hanya di cookie pengguna.
  const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');
  // Cabut semua sesi seorang pengguna (nonaktif, hapus, reset/ganti password), kecuali satu token bila diberikan.
  const revokeSessions = (userId, exceptToken) => store.cabutSesi(userId, exceptToken ? hashToken(exceptToken) : null);
  const clientIp = (req) => (trustProxy ? req.headers['x-nf-client-connection-ip'] : null) ?? req.socket.remoteAddress;

  // ---------- helper request/response ----------

  function send(res, status, body, headers = {}) {
    const isBuf = Buffer.isBuffer(body);
    const payload = isBuf || typeof body === 'string' ? body : JSON.stringify(body);
    res.writeHead(status, {
      'Content-Type': isBuf ? 'application/octet-stream' : typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      // Penyedia tile (dan pembatasan key per domain) membutuhkan Origin/Referer; kirim origin saja, bukan path.
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Content-Security-Policy': CSP,
      ...headers,
    });
    res.end(payload);
  }
  const json = (res, status, body, headers = {}) => send(res, status, body, { 'Cache-Control': 'no-store', ...headers });

  function readBody(req, limit) {
    return new Promise((resolve, reject) => {
      const declared = Number(req.headers['content-length']);
      if (declared > limit) {
        req.resume(); // buang sisa body agar klien menerima respons 413 dengan rapi
        return reject(new HttpError(413, 'Data terlalu besar'));
      }
      const chunks = [];
      let size = 0;
      let tooBig = false;
      req.on('data', (c) => {
        size += c.length;
        if (size > limit) {
          if (!tooBig) reject(new HttpError(413, 'Data terlalu besar'));
          tooBig = true;
          chunks.length = 0;
          return;
        }
        chunks.push(c);
      });
      req.on('end', () => resolve(Buffer.concat(chunks)));
      req.on('error', reject);
    });
  }

  async function readJson(req) {
    if (!(req.headers['content-type'] || '').startsWith('application/json')) {
      throw new HttpError(415, 'Content-Type harus application/json');
    }
    const raw = await readBody(req, 16 * 1024);
    try {
      return JSON.parse(raw.toString('utf8') || '{}');
    } catch {
      throw new HttpError(400, 'JSON tidak valid');
    }
  }

  function parseCookies(req) {
    const out = {};
    for (const part of (req.headers.cookie || '').split(';')) {
      const i = part.indexOf('=');
      if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
    }
    return out;
  }

  async function currentUser(req) {
    const token = parseCookies(req).sid;
    if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
    return (await store.userBySesi(hashToken(token), now())) ?? null;
  }

  async function requireUser(req) {
    const user = await currentUser(req);
    if (!user) throw new HttpError(401, 'Silakan login terlebih dahulu');
    return user;
  }

  // Server menegakkan izin; menyembunyikan tombol di browser bukan pengamanan.
  function checkCsrf(req) {
    if (req.headers['x-requested-with'] !== 'laporjalan') throw new HttpError(403, 'Permintaan tidak valid');
    const origin = req.headers.origin;
    if (origin) {
      let host;
      try { host = new URL(origin).host; } catch { host = null; }
      if (host !== req.headers.host) throw new HttpError(403, 'Origin tidak diizinkan');
    }
  }

  // ---------- presenter (tidak membocorkan identitas pelapor ke warga) ----------

  function laporanView(row, user) {
    const milik = row.pelapor_id === user.id;
    const view = {
      id: row.id,
      kelurahan: row.kelurahan,
      deskripsi: row.deskripsi,
      keparahan: row.keparahan,
      latitude: row.latitude,
      longitude: row.longitude,
      status: row.status,
      tanggal: row.tanggal,
      milik_saya: milik,
      dapat_diedit: can(user, 'laporan:edit', row),
    };
    if (can(user, 'pelapor:lihat', row)) view.pelapor_nama = row.pelapor_nama;
    view.dapat_diproses = can(user, 'laporan:status', row); // petugas: laporan ada di wilayah tugasnya
    return view;
  }

  function logView(row, user, laporan) {
    const oleh = can(user, 'pelapor:lihat', laporan) || row.aktor_peran === 'petugas' ? row.aktor_nama : 'Pelapor';
    return {
      id: row.id, waktu: row.waktu, jenis: row.jenis, status_dari: row.status_dari,
      status_ke: row.status_ke, catatan: row.catatan, foto_id: row.foto_id, oleh,
    };
  }

  // Foto bukti (bisa memuat wajah/plat nomor) hanya untuk pelapor dan petugas di wilayahnya; sebelum/sesudah untuk semua.
  const bolehLihatFoto = (user, jenis, laporan) =>
    can(user, jenis === 'bukti' ? 'foto:bukti:lihat' : 'foto:lihat', laporan);

  async function getLaporan(id) {
    const row = /^\d{1,9}$/.test(id) ? await store.laporanById(Number(id)) : null;
    if (!row) throw new HttpError(404, 'Laporan tidak ditemukan');
    return row;
  }

  async function detail(row, user) {
    const [foto, log] = await Promise.all([store.fotoByLaporan(row.id), store.logByLaporan(row.id)]);
    return {
      ...laporanView(row, user),
      foto: foto.filter((f) => bolehLihatFoto(user, f.jenis, row)).map(({ id, jenis, waktu }) => ({ id, jenis, waktu })),
      log: log.map((l) => logView(l, user, row)),
    };
  }

  // ---------- route handler ----------

  async function handleApi(req, res, url) {
    const { method } = req;
    const pathname = url.pathname;
    if (method !== 'GET' && method !== 'HEAD') checkCsrf(req);

    if (method === 'GET' && pathname === '/api/config') {
      return json(res, 200, {
        kelurahan: KELURAHAN, bounds: BOUNDS, center: CENTER, status: STATUS, maxPerHari: MAX_LAPORAN_PER_HARI,
        maxDeskripsi: MAX_DESKRIPSI, maxCatatan: MAX_CATATAN, maxFotoBytes: MAX_FOTO_BYTES, maxBukti: MAX_BUKTI, tiles,
      });
    }

    if (method === 'POST' && pathname === '/api/login') {
      const body = await readJson(req);
      const username = typeof body.username === 'string' ? body.username.slice(0, 64) : '';
      const password = typeof body.password === 'string' ? body.password.slice(0, 200) : '';
      const key = `${clientIp(req)}|${username}`;
      const t = now().getTime();
      if (await store.terblokir(key, now(), LOGIN_MAX_FAILS)) throw new HttpError(429, 'Terlalu banyak percobaan login. Coba lagi sebentar.');
      const user = await store.userByUsername(username);
      const ok = verifyPassword(password, user?.pass_salt ?? DUMMY.salt, user?.pass_hash ?? DUMMY.hash) && !!user;
      if (!ok) {
        await store.catatGagal(key, now(), LOGIN_WINDOW_MS);
        throw new HttpError(401, 'Username atau password salah');
      }
      await store.hapusGagal(key);
      // Password benar tetapi akun dinonaktifkan: beri tahu pemiliknya (hanya yang tahu password yang melihat pesan ini).
      if (user.aktif === false || user.dihapus_pada) throw new HttpError(403, 'Akun dinonaktifkan. Hubungi admin Dinas PU.');
      const token = crypto.randomBytes(32).toString('hex');
      await store.buatSesi(hashToken(token), user.id, new Date(t + SESSION_TTL_MS));
      store.bersihkanSesi(now()).catch(() => {}); // rapikan sesi kedaluwarsa (tidak menahan respons login)
      const cookie = `sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_MS / 1000}${secureCookies ? '; Secure' : ''}`;
      return json(res, 200, await store.userById(user.id), { 'Set-Cookie': cookie });
    }

    if (method === 'POST' && pathname === '/api/logout') {
      const token = parseCookies(req).sid;
      if (token && /^[0-9a-f]{64}$/.test(token)) await store.hapusSesi(hashToken(token));
      return json(res, 200, { ok: true }, { 'Set-Cookie': 'sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
    }

    if (method === 'GET' && pathname === '/api/me') {
      const user = await currentUser(req);
      return user ? json(res, 200, user) : json(res, 401, { error: 'Belum login' });
    }

    // Semua endpoint di bawah ini wajib login.
    const user = await requireUser(req);

    // Akun baru / hasil reset wajib mengganti password dulu; selain itu semua endpoint data ditutup.
    if (user.harus_ganti_password && !(method === 'POST' && pathname === '/api/me/password')) {
      throw new HttpError(403, 'Anda harus mengganti password terlebih dahulu');
    }

    if (method === 'POST' && pathname === '/api/me/password') {
      authorize(user, 'akun:ganti-password');
      const body = await readJson(req);
      const key = `ganti|${user.id}`;
      if (await store.terblokir(key, now(), LOGIN_MAX_FAILS)) throw new HttpError(429, 'Terlalu banyak percobaan. Coba lagi sebentar.');
      const row = await store.passwordRow(user.id);
      const lama = typeof body.lama === 'string' ? body.lama.slice(0, 200) : '';
      if (!row || !verifyPassword(lama, row.pass_salt, row.pass_hash)) {
        await store.catatGagal(key, now(), LOGIN_WINDOW_MS);
        throw new HttpError(400, 'Password lama salah');
      }
      await store.hapusGagal(key);
      const baru = validatePasswordBaru(body.baru, { lama, username: row.username });
      await store.gantiPassword(user.id, hashPassword(baru), now());
      await revokeSessions(user.id, parseCookies(req).sid); // sesi lain (mis. perangkat yang tertinggal) dikeluarkan
      return json(res, 200, { ok: true });
    }

    if (method === 'GET' && pathname === '/api/laporan') {
      authorize(user, 'laporan:lihat');
      const rows = await store.listLaporan({
        kelurahan: url.searchParams.get('kelurahan'),
        status: url.searchParams.get('status'),
        pelaporId: url.searchParams.get('saya') === '1' ? user.id : null,
        wilayah: url.searchParams.get('wilayah') === '1' && punyaWilayahTugas(user) ? user.wilayah : null,
      });
      return json(res, 200, rows.map((r) => laporanView(r, user)));
    }

    if (method === 'POST' && pathname === '/api/laporan') {
      authorize(user, 'laporan:buat');
      const data = validateLaporan(await readJson(req));
      const waktu = now();
      // pelapor, status, dan tanggal selalu ditentukan server; kuota harian dicek atomik di database.
      const id = await store.buatLaporan(user.id, data, waktu, hariWib(waktu), MAX_LAPORAN_PER_HARI);
      return json(res, 201, await detail(await store.laporanById(id), user));
    }

    const m = pathname.match(/^\/api\/laporan\/([^/]+)(?:\/(status|catatan|foto))?$/);
    if (m) {
      const [, idStr, sub] = m;
      const row = await getLaporan(idStr);

      if (!sub && method === 'GET') {
        authorize(user, 'laporan:lihat', row);
        return json(res, 200, await detail(row, user));
      }

      if (!sub && method === 'PATCH') {
        authorize(user, 'laporan:edit', row);
        const d = validateLaporan(await readJson(req));
        if (!(await store.updateLaporanBaru(row.id, user.id, d))) throw new HttpError(403, 'Laporan sudah diproses dan tidak dapat diedit');
        return json(res, 200, await detail(await store.laporanById(row.id), user));
      }

      if (sub === 'status' && method === 'POST') {
        authorize(user, 'laporan:status', row);
        const body = await readJson(req);
        const next = STATUS[STATUS.indexOf(row.status) + 1];
        if (!next || body.status !== next) throw new HttpError(400, `Status hanya dapat berubah dari ${row.status} ke ${next ?? '(tidak ada)'}`);
        const catatan = validateCatatan(body.catatan);
        // Compare-and-set + syarat foto sesudah dicek di dalam fungsi database.
        await store.ubahStatus(row.id, row.status, next, user.id, catatan, now());
        return json(res, 200, await detail(await store.laporanById(row.id), user));
      }

      if (sub === 'catatan' && method === 'POST') {
        authorize(user, 'laporan:catatan', row);
        const catatan = validateCatatan((await readJson(req)).catatan, { required: true });
        await store.tambahCatatan(row.id, user.id, catatan, now());
        return json(res, 201, await detail(row, user));
      }

      if (sub === 'foto' && method === 'POST') {
        const jenis = url.searchParams.get('jenis');
        if (!FOTO_JENIS.includes(jenis)) throw new HttpError(400, "Jenis foto harus 'bukti', 'sebelum', atau 'sesudah'");
        authorize(user, `foto:${jenis}:unggah`, row);
        const buf = await readBody(req, MAX_FOTO_BYTES);
        const kind = buf.length ? sniffImage(buf) : null;
        if (!kind) throw new HttpError(400, 'Foto harus JPG/PNG maks 2 MB');
        const clean = stripMetadata(buf, kind.mime); // buang EXIF/GPS; tolak berkas rusak
        // Nama berkas SELALU acak 128-bit dari server; nama asli dari klien tidak pernah dibaca atau disimpan.
        // Hash isi disimpan terpisah untuk verifikasi integritas saat berkas disajikan.
        const file = `${crypto.randomBytes(16).toString('hex')}.${kind.ext}`;
        const sha256 = crypto.createHash('sha256').update(clean).digest('hex');
        await fileStore.put(file, clean, kind.mime);
        try {
          const catatan = jenis === 'bukti' ? 'Bukti foto ditambahkan' : `Foto ${jenis} diunggah`;
          await store.tambahFoto(row.id, jenis, file, kind.mime, user.id, now(), catatan, sha256);
        } catch (err) {
          await fileStore.remove(file).catch(() => {});
          throw err;
        }
        return json(res, 201, await detail(await store.laporanById(row.id), user));
      }

      throw new HttpError(405, 'Metode tidak diizinkan');
    }

    // ---- administrasi: hanya admin (kebijakan 'pengguna:kelola' / 'audit:lihat') ----
    if (pathname === '/api/admin/pengguna' && method === 'GET') {
      authorize(user, 'pengguna:kelola');
      return json(res, 200, await store.listPengguna());
    }

    if (pathname === '/api/admin/pengguna' && method === 'POST') {
      authorize(user, 'pengguna:kelola');
      const p = validatePengguna(await readJson(req), PERAN);
      const { salt, hash } = hashPassword(p.password);
      const id = `u-${crypto.randomBytes(8).toString('hex')}`;
      await store.buatPengguna(user.id, { id, username: p.username, nama: p.nama, peran: p.peran, salt, hash }, now());
      if (p.wilayah.length) await store.aturWilayah(user.id, id, p.wilayah, now());
      return json(res, 201, { id, username: p.username, nama: p.nama, peran: p.peran, wilayah: p.wilayah });
    }

    const am = pathname.match(/^\/api\/admin\/pengguna\/([A-Za-z0-9_-]{1,40})$/);
    if (am && method === 'PATCH') {
      authorize(user, 'pengguna:kelola');
      const body = await readJson(req);
      if (!body || typeof body !== 'object' || Object.keys(body).some((k) => k !== 'peran')) throw new HttpError(400, 'Hanya peran yang dapat diubah');
      if (!PERAN.includes(body.peran)) throw new HttpError(400, 'Peran tidak valid');
      await store.ubahPeran(user.id, am[1], body.peran, now());
      return json(res, 200, await store.listPengguna());
    }

    if (am && method === 'DELETE') {
      authorize(user, 'pengguna:hapus');
      await store.hapusPengguna(user.id, am[1], now());
      await revokeSessions(am[1]);
      return json(res, 200, await store.listPengguna());
    }

    const aa = pathname.match(/^\/api\/admin\/pengguna\/([A-Za-z0-9_-]{1,40})\/(aktif|reset-password|wilayah)$/);
    if (aa) {
      const [, targetId, aksi] = aa;
      if (aksi === 'aktif' && method === 'POST') {
        authorize(user, 'pengguna:aktif');
        const body = await readJson(req);
        if (!body || typeof body !== 'object' || Object.keys(body).some((k) => k !== 'aktif') || typeof body.aktif !== 'boolean') throw new HttpError(400, 'Kirim { "aktif": true/false }');
        await store.ubahAktif(user.id, targetId, body.aktif, now());
        if (!body.aktif) await revokeSessions(targetId);
        return json(res, 200, await store.listPengguna());
      }
      if (aksi === 'reset-password' && method === 'POST') {
        authorize(user, 'pengguna:reset-password');
        const password = sandiSementara();
        await store.resetPassword(user.id, targetId, hashPassword(password), now());
        await revokeSessions(targetId);
        // Ditampilkan SEKALI kepada admin; yang tersimpan hanya hash-nya.
        return json(res, 200, { password });
      }
      if (aksi === 'wilayah' && method === 'PUT') {
        authorize(user, 'pengguna:wilayah');
        const body = await readJson(req);
        if (!body || typeof body !== 'object' || Object.keys(body).some((k) => k !== 'kelurahan')) throw new HttpError(400, 'Kirim { "kelurahan": [...] }');
        await store.aturWilayah(user.id, targetId, validateWilayah(body.kelurahan), now());
        return json(res, 200, await store.listPengguna());
      }
      throw new HttpError(405, 'Metode tidak diizinkan');
    }

    if (pathname === '/api/admin/audit' && method === 'GET') {
      authorize(user, 'audit:lihat');
      return json(res, 200, await store.listAudit());
    }

    const fm = pathname.match(/^\/api\/foto\/(\d{1,9})$/);
    if (fm && method === 'GET') {
      const foto = await store.fotoById(Number(fm[1]));
      if (!foto) throw new HttpError(404, 'Foto tidak ditemukan');
      authorize(user, foto.jenis === 'bukti' ? 'foto:bukti:lihat' : 'foto:lihat', foto);
      const etag = foto.sha256 ? `"${foto.sha256}"` : null;
      if (etag && req.headers['if-none-match'] === etag) return send(res, 304, '', { ETag: etag, 'Cache-Control': 'private, max-age=3600' });
      let data;
      try { data = await fileStore.get(foto.file); } catch { throw new HttpError(404, 'Berkas foto tidak ditemukan'); }
      // Berkas yang diubah di storage (disk/bucket) setelah diunggah tidak boleh disajikan.
      if (foto.sha256 && crypto.createHash('sha256').update(data).digest('hex') !== foto.sha256) {
        console.error(`Integritas foto gagal: id=${foto.id} file=${foto.file}`);
        throw new HttpError(500, 'Integritas foto gagal diverifikasi');
      }
      // Tanpa nama berkas asli: Content-Disposition inline tidak membawa filename.
      const headers = { 'Content-Type': foto.mime, 'Content-Disposition': 'inline', 'Cache-Control': 'private, max-age=3600' };
      if (etag) headers.ETag = etag;
      return send(res, 200, data, headers);
    }

    throw new HttpError(404, 'Endpoint tidak ditemukan');
  }

  function serveStatic(req, res, url) {
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Metode tidak diizinkan');
    let rel;
    try { rel = decodeURIComponent(url.pathname); } catch { throw new HttpError(400, 'URL tidak valid'); }
    if (rel === '/') rel = '/index.html';
    let file = path.resolve(PUBLIC_DIR, '.' + rel);
    if (!file.startsWith(PUBLIC_DIR + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      // Rute sisi-klien tanpa ekstensi (mis. /masuk) disajikan index.html. Berkas berekstensi yang tidak ada tetap 404.
      // Yang disajikan selalu index.html tetap, bukan path dari permintaan, jadi tidak ada risiko path traversal.
      const index = path.join(PUBLIC_DIR, 'index.html');
      if (path.extname(rel) || !fs.existsSync(index)) throw new HttpError(404, 'Tidak ditemukan');
      file = index;
    }
    const type = MIME[path.extname(file)] ?? 'application/octet-stream';
    // Aset ber-hash dari Vite (/assets/...) aman di-cache lama; index.html harus selalu dicek ulang.
    const cache = file.startsWith(path.join(PUBLIC_DIR, 'assets') + path.sep) ? 'public, max-age=31536000, immutable' : 'no-cache';
    return send(res, 200, req.method === 'HEAD' ? '' : fs.readFileSync(file), { 'Content-Type': type, 'Cache-Control': cache });
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) await handleApi(req, res, url);
      else serveStatic(req, res, url);
    } catch (err) {
      req.resume(); // buang sisa body agar klien tetap menerima respons error dengan rapi
      if (err instanceof HttpError) {
        return json(res, err.status, { error: err.message });
      }
      console.error(err);
      json(res, 500, { error: 'Terjadi kesalahan di server' });
    }
  });

  return {
    server,
    db,
    store,
    files: fileStore,
    close: async () => {
      await new Promise((resolve) => { server.close(() => resolve()); server.closeAllConnections?.(); });
      await db.close();
    },
  };
}
