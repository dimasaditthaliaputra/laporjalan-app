// Tes ini memetakan kriteria penerimaan di PRD.md bagian 7.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { createApp } from '../src/app.js';
import { ensureSchema } from '../src/db.js';
import { fotoSebelum, fotoSesudah } from '../src/png.js';

// Secara bawaan tes memakai Postgres tertanam (PGlite). Isi TEST_DATABASE_URL untuk menjalankan
// tes yang sama terhadap Postgres sungguhan (mis. Supabase). Database itu DIKOSONGKAN, jadi namanya wajib memuat "test".
const REAL_DB = process.env.TEST_DATABASE_URL;

async function resetRealDb(url) {
  if (!/\/[^/?]*test[^/?]*(\?|$)/i.test(url)) throw new Error('TEST_DATABASE_URL harus menunjuk database yang namanya memuat "test"');
  const c = new pg.Client({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } });
  await c.connect();
  await c.query('drop schema public cascade; create schema public;');
  await c.end();
}

let app, base, tmp, clock;

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'laporjalan-'));
  clock = new Date('2026-11-30T03:00:00Z'); // 10.00 WIB
  if (REAL_DB) await resetRealDb(REAL_DB);
  app = await createApp({ databaseUrl: REAL_DB, uploadDir: path.join(tmp, 'uploads'), now: () => clock, withSeed: true });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.address().port}`;
});

after(async () => {
  await app.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

class Client {
  cookie = '';
  async req(method, url, { body, raw, headers = {} } = {}) {
    const h = { 'X-Requested-With': 'laporjalan', ...headers };
    if (this.cookie) h.Cookie = this.cookie;
    let payload;
    if (raw) payload = raw;
    else if (body !== undefined) { h['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(base + url, { method, headers: h, body: payload });
    const set = res.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0];
    const text = await res.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data, headers: res.headers };
  }
  get = (u) => this.req('GET', u);
  post = (u, body) => this.req('POST', u, { body });
  patch = (u, body) => this.req('PATCH', u, { body });
  async login(username, password) {
    const r = await this.post('/api/login', { username, password });
    assert.equal(r.status, 200, `login ${username} gagal`);
    return this;
  }
}
const as = (u, p) => new Client().login(u, p);
const warga = (n) => as(`warga_${n}`, 'warga123');
const petugas = () => as('petugas', 'petugas123');

const valid = (o = {}) => ({ kelurahan: 'Klojen', deskripsi: 'Lubang besar depan SDN 2', keparahan: 2, latitude: -7.97, longitude: 112.63, ...o });

// ---------- ✅ skenario berhasil ----------

test('warga kirim laporan valid → status Baru, tanggal server, log "dibuat", muncul di Laporan Saya dan di petugas', async () => {
  const a = await warga('a');
  const r = await a.post('/api/laporan', valid());
  assert.equal(r.status, 201);
  assert.equal(r.data.status, 'Baru');
  assert.equal(r.data.tanggal, clock.toISOString());
  assert.equal(r.data.log[0].jenis, 'dibuat');

  const saya = await a.get('/api/laporan?saya=1');
  assert.ok(saya.data.some((l) => l.id === r.data.id));
  const p = await petugas();
  const semua = await p.get('/api/laporan');
  assert.ok(semua.data.some((l) => l.id === r.data.id));
});

test('klien tidak bisa menentukan pelapor; pelapor diambil dari sesi', async () => {
  const b = await warga('b');
  const r = await b.post('/api/laporan', valid({ deskripsi: 'cek pelapor' }));
  // field tak dikenal (mis. pelapor_id) ditolak
  const x = await b.post('/api/laporan', { ...valid(), pelapor_id: 'u-warga-a' });
  assert.equal(x.status, 400);
  assert.equal(r.data.milik_saya, true);
});

// ---------- ❌ skenario yang harus ditolak ----------

test('ditolak: keparahan 99, 0, 2.5, "2"', async () => {
  const a = await warga('a');
  for (const keparahan of [99, 0, 2.5, '2', null]) {
    const r = await a.post('/api/laporan', valid({ keparahan }));
    assert.equal(r.status, 400, `keparahan ${JSON.stringify(keparahan)}`);
    assert.match(r.data.error, /Keparahan harus 1–3/);
  }
});

test('ditolak: deskripsi kosong / spasi / > 500 karakter; 500 karakter lolos', async () => {
  const a = await warga('a');
  assert.match((await a.post('/api/laporan', valid({ deskripsi: '' }))).data.error, /Deskripsi wajib diisi/);
  assert.match((await a.post('/api/laporan', valid({ deskripsi: '   ' }))).data.error, /Deskripsi wajib diisi/);
  const r501 = await a.post('/api/laporan', valid({ deskripsi: 'x'.repeat(501) }));
  assert.equal(r501.status, 400);
  assert.match(r501.data.error, /maksimal 500/);
  const r500 = await a.post('/api/laporan', valid({ deskripsi: 'x'.repeat(500) }));
  assert.equal(r500.status, 201);
});

test('ditolak: deskripsi berisi HTML/script', async () => {
  const a = await warga('a');
  for (const deskripsi of ['<script>alert(1)</script>', 'halo <b>tebal</b>', '<img src=x onerror=alert(1)>']) {
    const r = await a.post('/api/laporan', valid({ deskripsi }));
    assert.equal(r.status, 400);
    assert.match(r.data.error, /HTML\/script/);
  }
});

test('ditolak: warga mengirim status "Selesai" saat membuat laporan', async () => {
  const a = await warga('a');
  const r = await a.post('/api/laporan', { ...valid(), status: 'Selesai' });
  assert.equal(r.status, 403);
});

test('ditolak: koordinat di luar wilayah / bukan angka / tidak ada', async () => {
  const a = await warga('a');
  for (const patch of [{ latitude: 999 }, { longitude: -5 }, { latitude: '1' }, { latitude: 'abc' }, { latitude: -7.97, longitude: 200 }]) {
    const r = await a.post('/api/laporan', valid(patch));
    assert.equal(r.status, 400);
    assert.match(r.data.error, /Lokasi tidak valid/);
  }
  const { latitude, longitude, ...tanpaLokasi } = valid();
  const r = await a.post('/api/laporan', tanpaLokasi);
  assert.match(r.data.error, /Pilih lokasi di peta/);
});

test('ditolak: laporan ke-4 di hari yang sama; hari berikutnya (WIB) boleh lagi', async () => {
  const c = await as('warga_b', 'warga123');
  // warga_b sudah mengirim 1 laporan di tes sebelumnya ("cek pelapor"); isi sampai 3
  let sukses = 0;
  let ditolak;
  for (let i = 0; i < 5; i++) {
    const r = await c.post('/api/laporan', valid({ deskripsi: `kuota ${i}` }));
    if (r.status === 201) sukses++;
    else { ditolak = r; break; }
  }
  assert.ok(ditolak, 'harus ada penolakan');
  assert.equal(ditolak.status, 429);
  assert.match(ditolak.data.error, /Batas 3 laporan per hari/);
  assert.equal(sukses, 2); // 1 sebelumnya + 2 = 3

  clock = new Date('2026-11-30T17:30:00Z'); // 00.30 WIB hari berikutnya
  assert.equal((await c.post('/api/laporan', valid())).status, 401, 'sesi 8 jam sudah kedaluwarsa');
  const c2 = await warga('b');
  const lagi = await c2.post('/api/laporan', valid({ deskripsi: 'hari berikutnya' }));
  assert.equal(lagi.status, 201);
  clock = new Date('2026-11-30T03:00:00Z');
});

test('edit: pemilik boleh saat Baru; tidak bisa mengubah status; bukan pemilik ditolak; setelah Diproses ditolak', async () => {
  const a = await warga('a');
  const b = await warga('b');
  const p = await petugas();
  const created = await a.post('/api/laporan', valid({ deskripsi: 'akan diedit', kelurahan: 'Kauman' }));
  // kuota warga_a mungkin penuh dari tes sebelumnya; pakai laporan seed bila perlu
  const id = created.status === 201 ? created.data.id : (await a.get('/api/laporan?saya=1&status=Baru')).data[0].id;

  const ok = await a.patch(`/api/laporan/${id}`, valid({ deskripsi: 'sudah diedit' }));
  assert.equal(ok.status, 200);
  assert.equal(ok.data.deskripsi, 'sudah diedit');

  assert.equal((await a.patch(`/api/laporan/${id}`, { ...valid(), status: 'Selesai' })).status, 403);
  assert.equal((await b.patch(`/api/laporan/${id}`, valid({ deskripsi: 'dibajak' }))).status, 403);
  assert.equal((await p.patch(`/api/laporan/${id}`, valid())).status, 403);

  await p.post(`/api/laporan/${id}/status`, { status: 'Diproses' });
  const late = await a.patch(`/api/laporan/${id}`, valid({ deskripsi: 'terlambat' }));
  assert.equal(late.status, 403);
  const after = await a.get(`/api/laporan/${id}`);
  assert.equal(after.data.deskripsi, 'sudah diedit');
});

test('ditolak: warga mengubah status / unggah foto / catatan; log tidak punya endpoint ubah-hapus', async () => {
  const a = await warga('a');
  const id = (await a.get('/api/laporan')).data[0].id;
  assert.equal((await a.post(`/api/laporan/${id}/status`, { status: 'Diproses' })).status, 403);
  assert.equal((await a.post(`/api/laporan/${id}/catatan`, { catatan: 'halo' })).status, 403);
  const foto = await a.req('POST', `/api/laporan/${id}/foto?jenis=sebelum`, { raw: fotoSebelum(), headers: { 'Content-Type': 'image/png' } });
  assert.equal(foto.status, 403);
  for (const m of ['PUT', 'PATCH', 'DELETE']) {
    const r = await a.req(m, `/api/laporan/${id}/log/1`, { body: {} });
    assert.ok([404, 405].includes(r.status));
  }
  // append-only ditegakkan oleh trigger di database
  await assert.rejects(app.db.query('DELETE FROM log_pengerjaan'), /tidak dapat diubah atau dihapus/);
  await assert.rejects(app.db.query("UPDATE log_pengerjaan SET catatan = 'x'"), /tidak dapat diubah atau dihapus/);
  await assert.rejects(app.db.query('TRUNCATE log_pengerjaan'), /tidak dapat diubah atau dihapus/);
});

// ---------- ✅ skenario petugas + ❌ foto/log ----------

test('petugas: foto sebelum → Diproses + catatan → foto sesudah → Selesai; log mencatat semua langkah', async () => {
  const a = await warga('a');
  const p = await petugas();
  const baru = (await p.get('/api/laporan?status=Baru')).data[0];
  const id = baru.id;
  assert.ok(baru.pelapor_nama, 'petugas melihat nama pelapor');

  const up = (jenis, buf, type = 'image/png') => p.req('POST', `/api/laporan/${id}/foto?jenis=${jenis}`, { raw: buf, headers: { 'Content-Type': type } });

  // sesudah belum boleh saat Baru
  assert.equal((await up('sesudah', fotoSesudah())).status, 400);
  assert.equal((await up('sebelum', fotoSebelum())).status, 201);

  // lompat langsung ke Selesai ditolak
  assert.equal((await p.post(`/api/laporan/${id}/status`, { status: 'Selesai' })).status, 400);
  const diproses = await p.post(`/api/laporan/${id}/status`, { status: 'Diproses', catatan: 'Tim menuju lokasi' });
  assert.equal(diproses.status, 200);
  assert.equal(diproses.data.status, 'Diproses');

  // Selesai tanpa foto sesudah ditolak
  const tanpaFoto = await p.post(`/api/laporan/${id}/status`, { status: 'Selesai' });
  assert.equal(tanpaFoto.status, 400);
  assert.match(tanpaFoto.data.error, /foto sesudah/);

  assert.equal((await p.post(`/api/laporan/${id}/catatan`, { catatan: 'Pemadatan selesai' })).status, 201);
  assert.equal((await up('sesudah', fotoSesudah())).status, 201);
  const selesai = await p.post(`/api/laporan/${id}/status`, { status: 'Selesai' });
  assert.equal(selesai.data.status, 'Selesai');

  // tidak bisa mundur / lewat Selesai
  assert.equal((await p.post(`/api/laporan/${id}/status`, { status: 'Diproses' })).status, 400);

  const jenisLog = selesai.data.log.map((l) => l.jenis);
  assert.deepEqual(jenisLog, ['dibuat', 'foto', 'status', 'catatan', 'foto', 'status']);

  // warga pemilik melihat status terbaru
  const lihat = await a.get(`/api/laporan/${id}`);
  assert.equal(lihat.data.status, 'Selesai');
});

test('ditolak: foto bukan JPG/PNG, kosong, > 2 MB, ekstensi palsu', async () => {
  const p = await petugas();
  const id = (await p.get('/api/laporan')).data[0].id;
  const up = (buf, type = 'image/png') => p.req('POST', `/api/laporan/${id}/foto?jenis=sebelum`, { raw: buf, headers: { 'Content-Type': type } });
  const exe = await up(Buffer.from('MZ\x90\x00 ini bukan gambar'), 'image/png');
  assert.equal(exe.status, 400);
  assert.match(exe.data.error, /JPG\/PNG maks 2 MB/);
  assert.equal((await up(Buffer.from('<html><script>alert(1)</script></html>'), 'image/png')).status, 400);
  assert.equal((await up(Buffer.alloc(0))).status, 400);
  const besar = Buffer.concat([fotoSebelum(), Buffer.alloc(2 * 1024 * 1024)]);
  assert.equal((await up(besar)).status, 413);
});

test('ditolak: catatan petugas berisi <script> atau > 300 karakter', async () => {
  const p = await petugas();
  const id = (await p.get('/api/laporan')).data[0].id;
  assert.equal((await p.post(`/api/laporan/${id}/catatan`, { catatan: '<script>1</script>' })).status, 400);
  assert.equal((await p.post(`/api/laporan/${id}/catatan`, { catatan: 'y'.repeat(301) })).status, 400);
  assert.equal((await p.post(`/api/laporan/${id}/catatan`, { catatan: '   ' })).status, 400);
});

test('petugas tidak boleh membuat laporan', async () => {
  const p = await petugas();
  assert.equal((await p.post('/api/laporan', valid())).status, 403);
});

// ---------- ✅ warga memantau + privasi ----------

test('warga B (bukan pelapor) melihat laporan Selesai lengkap dengan foto & log, tanpa identitas pelapor', async () => {
  const b = await warga('b');
  const seedSelesai = (await b.get('/api/laporan?status=Selesai')).data.find((l) => !l.milik_saya);
  assert.ok(seedSelesai);
  const d = await b.get(`/api/laporan/${seedSelesai.id}`);
  assert.equal(d.status, 200);
  assert.deepEqual(d.data.foto.map((f) => f.jenis).sort(), ['sebelum', 'sesudah']);
  assert.ok(d.data.log.length >= 3);

  const mentah = JSON.stringify([d.data, (await b.get('/api/laporan')).data]);
  assert.ok(!mentah.includes('pelapor_id'));
  assert.ok(!mentah.includes('u-warga-a'));
  assert.ok(!mentah.includes('Siti'), 'nama pelapor tidak boleh bocor ke warga lain');
  assert.ok(!('pelapor_nama' in d.data));

  const f = await b.req('GET', `/api/foto/${d.data.foto[0].id}`);
  assert.equal(f.status, 200);
  assert.equal(f.headers.get('content-type'), 'image/png');
});

// ---------- auth, CSRF, header ----------

test('endpoint data butuh login; foto butuh login', async () => {
  const anon = new Client();
  assert.equal((await anon.get('/api/laporan')).status, 401);
  assert.equal((await anon.get('/api/laporan/1')).status, 401);
  assert.equal((await anon.get('/api/foto/1')).status, 401);
  assert.equal((await anon.post('/api/laporan', valid())).status, 401);
});

test('login salah ditolak dan dibatasi (rate limit)', async () => {
  const c = new Client();
  let last;
  // username khusus supaya tidak mengunci akun demo yang dipakai tes lain
  for (let i = 0; i < 6; i++) last = await c.post('/api/login', { username: 'penyerang', password: 'salah' });
  assert.equal(last.status, 429);
});

test('permintaan tanpa header CSRF atau dari origin lain ditolak', async () => {
  const a = await warga('a');
  const noHeader = await fetch(base + '/api/logout', { method: 'POST', headers: { Cookie: a.cookie } });
  assert.equal(noHeader.status, 403);
  const evil = await fetch(base + '/api/logout', { method: 'POST', headers: { Cookie: a.cookie, 'X-Requested-With': 'laporjalan', Origin: 'https://evil.example' } });
  assert.equal(evil.status, 403);
});

test('cookie sesi HttpOnly + SameSite; header keamanan terpasang; tidak ada path traversal', async () => {
  const res = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'laporjalan' }, body: JSON.stringify({ username: 'petugas', password: 'petugas123' }) });
  const cookie = res.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');

  const t = await fetch(base + '/..%2f..%2fpackage.json');
  assert.equal(t.status, 404);
  const t2 = await fetch(base + '/%2e%2e/package.json');
  assert.equal(t2.status, 404);
});

test('kode server, database, dan hash password tidak bisa diunduh; /api/me tidak memuat hash', async () => {
  for (const p of ['/src/app.js', '/data/laporjalan.db', '/../src/db.js', '/package.json', '/test/api.test.js']) {
    assert.equal((await fetch(base + p)).status, 404, p);
  }
  const me = await (await warga('a')).get('/api/me');
  assert.deepEqual(Object.keys(me.data).sort(), ['harus_ganti_password', 'id', 'nama', 'peran', 'wilayah']);
  assert.ok(!/pass_hash|pass_salt|"hash"|"salt"/i.test(JSON.stringify(me.data)));
});

// ---------- konfigurasi tile peta ----------

test('tile peta: tanpa key → OpenStreetMap; key valid → MapTiler; key aneh diabaikan', async () => {
  const cfg = (await new Client().get('/api/config')).data;
  assert.equal(cfg.tiles.provider, 'osm');
  assert.ok(!JSON.stringify(cfg).includes('key='));

  const make = async (key) => {
    const a = await createApp({ uploadDir: path.join(tmp, 'u2'), mapTilerKey: key });
    await new Promise((r) => a.server.listen(0, '127.0.0.1', r));
    const res = await fetch(`http://127.0.0.1:${a.server.address().port}/api/config`);
    const csp = res.headers.get('content-security-policy');
    const data = await res.json();
    await a.close();
    return { data, csp };
  };
  const ok = await make('abcDEF123456');
  assert.equal(ok.data.tiles.provider, 'maptiler');
  assert.match(ok.data.tiles.light, /^https:\/\/api\.maptiler\.com\/maps\/streets-v2\/256\/\{z\}\/\{x\}\/\{y\}\.png\?key=abcDEF123456$/);
  assert.match(ok.data.tiles.dark, /streets-v2-dark/);
  assert.match(ok.csp, /img-src[^;]*https:\/\/api\.maptiler\.com/);

  // key berisi karakter berbahaya tidak boleh masuk ke URL
  const bad = await make('x&evil=1"><script>');
  assert.equal(bad.data.tiles.provider, 'osm');
});

// ---------- foto bukti dari warga ----------

const u16 = (n) => Buffer.from([n >> 8, n & 255]);
const seg = (marker, payload) => Buffer.concat([Buffer.from([0xff, marker]), u16(payload.length + 2), payload]);
// JPEG minimal berisi EXIF (GPS), komentar, JFIF dan data gambar.
const jpegDenganExif = () => Buffer.concat([
  Buffer.from([0xff, 0xd8]),
  seg(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1')),
  seg(0xe1, Buffer.from('Exif\0\0GPS-SECRET-LAT-7.97', 'latin1')),
  seg(0xfe, Buffer.from('komentar-rahasia', 'latin1')),
  seg(0xda, Buffer.from([0x00])),
  Buffer.from([0x12, 0x34, 0x56]),
  Buffer.from([0xff, 0xd9]),
]);
const pngDenganTeks = () => {
  const png = fotoSebelum();
  const data = Buffer.from('Location\0secret-gps-info', 'latin1');
  const body = Buffer.concat([Buffer.from('tEXt', 'latin1'), data]);
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(body));
  const chunk = Buffer.concat([len, body, crc]);
  return Buffer.concat([png.subarray(0, 33), chunk, png.subarray(33)]); // setelah IHDR
};

let bukti; // { id } laporan baru milik warga A pada hari baru

test('bukti: warga melampirkan foto ke laporannya; hanya pelapor dan petugas yang melihatnya', async () => {
  clock = new Date('2026-12-05T03:00:00Z'); // hari baru → kuota segar
  const a = await warga('a');
  const b = await warga('b');
  const p = await petugas();
  const r = await a.post('/api/laporan', valid({ deskripsi: 'dengan bukti foto' }));
  assert.equal(r.status, 201);
  bukti = { id: r.data.id };

  const up = (c, jenis, buf = fotoSebelum(), type = 'image/png') =>
    c.req('POST', `/api/laporan/${bukti.id}/foto?jenis=${jenis}`, { raw: buf, headers: { 'Content-Type': type } });
  assert.equal((await up(a, 'bukti')).status, 201);
  const dua = await up(a, 'bukti', fotoSesudah());
  assert.equal(dua.status, 201);
  assert.deepEqual(dua.data.foto.map((f) => f.jenis), ['bukti', 'bukti']);
  assert.equal(dua.data.log.filter((l) => l.jenis === 'foto' && l.catatan === 'Bukti foto ditambahkan').length, 2);

  // pelapor dan petugas melihat; warga lain tidak
  const fid = dua.data.foto[0].id;
  assert.equal((await a.req('GET', `/api/foto/${fid}`)).status, 200);
  assert.equal((await p.req('GET', `/api/foto/${fid}`)).status, 200);
  assert.equal((await p.get(`/api/laporan/${bukti.id}`)).data.foto.length, 2);
  const lihatB = await b.get(`/api/laporan/${bukti.id}`);
  assert.equal(lihatB.data.foto.length, 0, 'foto bukti tidak boleh terdaftar untuk warga lain');
  assert.equal((await b.req('GET', `/api/foto/${fid}`)).status, 403);
  assert.equal((await new Client().req('GET', `/api/foto/${fid}`)).status, 401);
});

test('bukti: maksimal 3, hanya pemilik, hanya saat Baru, bukan jenis petugas', async () => {
  const a = await warga('a');
  const b = await warga('b');
  const p = await petugas();
  const up = (c, jenis, id = bukti.id) =>
    c.req('POST', `/api/laporan/${id}/foto?jenis=${jenis}`, { raw: fotoSebelum(), headers: { 'Content-Type': 'image/png' } });

  assert.equal((await up(a, 'bukti')).status, 201); // ke-3
  const ke4 = await up(a, 'bukti');
  assert.equal(ke4.status, 400);
  assert.match(ke4.data.error, /Maksimal 3 foto bukti/);

  assert.equal((await up(b, 'bukti')).status, 403, 'bukan pemilik');
  assert.equal((await up(p, 'bukti')).status, 403, 'petugas tidak mengunggah bukti');
  assert.equal((await up(a, 'sebelum')).status, 403, 'warga tidak mengunggah foto sebelum');
  assert.equal((await up(a, 'sesudah')).status, 403, 'warga tidak mengunggah foto sesudah');
  assert.equal((await up(a, 'lainnya')).status, 400, 'jenis tidak dikenal');

  const total = (await a.get(`/api/laporan/${bukti.id}`)).data.foto.filter((f) => f.jenis === 'bukti').length;
  assert.equal(total, 3);

  // setelah diproses petugas, warga tidak boleh menambah bukti
  const r2 = await a.post('/api/laporan', valid({ deskripsi: 'akan diproses' }));
  await p.post(`/api/laporan/${r2.data.id}/status`, { status: 'Diproses' });
  const telat = await up(a, 'bukti', r2.data.id);
  assert.equal(telat.status, 403);
  assert.match(telat.data.error, /berstatus Baru/);
});

test('bukti: metadata EXIF/GPS dan teks PNG dibuang sebelum disimpan; berkas rusak ditolak', async () => {
  const a = await warga('a');
  const r = await a.post('/api/laporan', valid({ deskripsi: 'tes exif' }));
  const post = (buf, type) => a.req('POST', `/api/laporan/${r.data.id}/foto?jenis=bukti`, { raw: buf, headers: { 'Content-Type': type } });

  const jpeg = jpegDenganExif();
  assert.ok(jpeg.includes('GPS-SECRET-LAT'));
  const up1 = await post(jpeg, 'image/jpeg');
  assert.equal(up1.status, 201);
  const disimpan = await a.req('GET', `/api/foto/${up1.data.foto[0].id}`);
  const bytes = Buffer.from(await (await fetch(base + `/api/foto/${up1.data.foto[0].id}`, { headers: { Cookie: a.cookie } })).arrayBuffer());
  assert.equal(disimpan.status, 200);
  assert.ok(!bytes.includes('GPS-SECRET-LAT'), 'EXIF/GPS harus hilang');
  assert.ok(!bytes.includes('komentar-rahasia'), 'komentar JPEG harus hilang');
  assert.ok(bytes.includes('JFIF'), 'segmen lain dipertahankan');
  assert.deepEqual([...bytes.subarray(0, 2)], [0xff, 0xd8]);
  assert.deepEqual([...bytes.subarray(-2)], [0xff, 0xd9]);

  const up2 = await post(pngDenganTeks(), 'image/png');
  assert.equal(up2.status, 201);
  const fid = up2.data.foto.at(-1).id;
  const png = Buffer.from(await (await fetch(base + `/api/foto/${fid}`, { headers: { Cookie: a.cookie } })).arrayBuffer());
  assert.ok(!png.includes('secret-gps-info'), 'chunk tEXt harus hilang');
  assert.ok(png.equals(fotoSebelum()), 'sisa chunk PNG identik dengan aslinya');

  // berkas terpotong / struktur rusak
  assert.equal((await post(jpeg.subarray(0, jpeg.length - 6), 'image/jpeg')).status, 400);
  assert.equal((await post(fotoSebelum().subarray(0, 60), 'image/png')).status, 400);
});

test('config tidak membocorkan kredensial dan memuat batas bukti', async () => {
  const raw = JSON.stringify((await new Client().get('/api/config')).data);
  assert.match(raw, /"maxBukti":3/);
  assert.ok(!/DATABASE|service_role|SERVICE_ROLE|postgres/i.test(raw));
});

// ---------- keamanan skema database (RLS, hak akses fungsi) ----------

test('skema: anon/authenticated Supabase tidak bisa membaca tabel maupun memanggil fungsi', async () => {
  const db = await PGlite.create();
  // Meniru Supabase: role publik + hak default pada objek baru di schema public.
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  `);
  await ensureSchema({ exec: (s) => db.exec(s) });
  await ensureSchema({ exec: (s) => db.exec(s) }); // idempotent
  await db.exec("insert into pengguna values ('u1','x','X','warga','s','h')");

  for (const role of ['anon', 'authenticated']) {
    await db.exec(`set role ${role}`);
    for (const t of ['pengguna', 'laporan', 'foto', 'log_pengerjaan']) {
      await assert.rejects(db.query(`select * from ${t}`), /permission denied/, `${role} baca ${t}`);
    }
    await assert.rejects(db.query("insert into laporan (pelapor_id, kelurahan, deskripsi, keparahan, latitude, longitude, tanggal, hari) values ('u1','Klojen','x',1,0,0,now(),'2026-01-01')"), /permission denied/);
    await assert.rejects(db.query("select buat_laporan('u1','Klojen','x',1,-7.9,112.6, now(), '2026-01-01', 3)"), /permission denied/, `${role} panggil fungsi`);
    await db.exec('reset role');
  }
  // pemilik (server) tetap bisa memakai fungsi
  const ok = await db.query("select buat_laporan('u1','Klojen','x',1,-7.9,112.6, now(), '2026-01-01', 3) as id");
  assert.equal(ok.rows[0].id, 1);
  await db.close();
});

test('skema: fungsi database menegakkan kuota, maks bukti, dan syarat foto sesudah', async () => {
  const db = await PGlite.create();
  await ensureSchema({ exec: (s) => db.exec(s) });
  await db.exec("insert into pengguna values ('u1','x','X','warga','s','h'), ('p1','p','P','petugas','s','h')");
  await db.exec("insert into petugas_wilayah values ('p1','Klojen')"); // petugas hanya bisa bertindak di wilayahnya
  const buat = () => db.query("select buat_laporan('u1','Klojen','x',1,-7.9,112.6, now(), '2026-01-01', 3) as id");
  const ids = [];
  for (let i = 0; i < 3; i++) ids.push((await buat()).rows[0].id);
  await assert.rejects(buat(), /KUOTA_HARIAN/);

  const foto = (jenis, n) => db.query("select tambah_foto($1,$2,$3,'image/png',$4, now(), 'c', 3, 'deadbeef')", [ids[0], jenis, n, jenis === 'bukti' ? 'u1' : 'p1']);
  for (let i = 0; i < 3; i++) await foto('bukti', `b${i}.png`);
  await assert.rejects(foto('bukti', 'b3.png'), /MAKS_BUKTI/);
  await assert.rejects(foto('sesudah', 's0.png'), /SESUDAH_BARU/);
  await assert.rejects(db.query("select ubah_status($1,'Diproses','Selesai','p1',null, now())", [ids[0]]), /FOTO_SESUDAH|STATUS_BERUBAH/);

  await db.query("select ubah_status($1,'Baru','Diproses','p1',null, now())", [ids[0]]);
  await assert.rejects(db.query("select ubah_status($1,'Baru','Diproses','p1',null, now())", [ids[0]]), /STATUS_BERUBAH/, 'compare-and-set');
  await assert.rejects(db.query("select ubah_status($1,'Diproses','Selesai','p1',null, now())", [ids[0]]), /FOTO_SESUDAH/);
  await foto('sesudah', 's0.png');
  await db.query("select ubah_status($1,'Diproses','Selesai','p1',null, now())", [ids[0]]);
  await assert.rejects(foto('bukti', 'b9.png'), /BUKAN_BARU/);
  await db.close();
});

// ---------- nama berkas acak + hash isi ----------

test('file: nama acak (nama asli klien diabaikan), SHA-256 tersimpan dan diverifikasi, ETag, berkas yang diubah ditolak', async () => {
  clock = new Date('2026-12-10T03:00:00Z');
  const a = await warga('a');
  const r = await a.post('/api/laporan', valid({ deskripsi: 'tes hash berkas' }));
  const kirim = () => a.req('POST', `/api/laporan/${r.data.id}/foto?jenis=bukti`, {
    raw: fotoSebelum(),
    headers: { 'Content-Type': 'image/png', 'Content-Disposition': 'attachment; filename="rahasia-ktp.png"' },
  });
  assert.equal((await kirim()).status, 201);
  assert.equal((await kirim()).status, 201);

  const { rows } = await app.db.query('SELECT id, file, sha256 FROM foto WHERE laporan_id = $1 ORDER BY id', [r.data.id]);
  assert.equal(rows.length, 2);
  for (const f of rows) {
    assert.match(f.file, /^[0-9a-f]{32}\.png$/, 'nama berkas harus 128-bit acak');
    assert.ok(!f.file.includes('rahasia'), 'nama asli dari klien tidak boleh dipakai');
    assert.match(f.sha256, /^[0-9a-f]{64}$/);
  }
  assert.notEqual(rows[0].file, rows[1].file, 'isi sama tetap mendapat nama berbeda');
  assert.equal(rows[0].sha256, rows[1].sha256);
  assert.equal(rows[0].sha256, crypto.createHash('sha256').update(fotoSebelum()).digest('hex'));

  const ambil = (id, headers = {}) => fetch(`${base}/api/foto/${id}`, { headers: { Cookie: a.cookie, ...headers } });
  const res = await ambil(rows[0].id);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-disposition'), 'inline');
  assert.equal(res.headers.get('etag'), `"${rows[0].sha256}"`);
  const bytes = Buffer.from(await res.arrayBuffer());
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), rows[0].sha256);
  assert.equal((await ambil(rows[0].id, { 'If-None-Match': `"${rows[0].sha256}"` })).status, 304);

  // berkas diubah langsung di storage → tidak boleh disajikan
  fs.writeFileSync(path.join(tmp, 'uploads', rows[1].file), Buffer.from('diganti penyerang'));
  const rusak = await ambil(rows[1].id);
  assert.equal(rusak.status, 500);
  assert.match((await rusak.json()).error, /Integritas foto gagal/);

  // semua foto seed juga punya hash
  assert.equal((await app.db.query('SELECT count(*)::int AS n FROM foto WHERE sha256 IS NULL')).rows[0].n, 0);
});

test('skema: bisa ditingkatkan dari versi lama (tanpa kolom sha256, fungsi tambah_foto 8 parameter)', async () => {
  const db = await PGlite.create();
  const adapter = { exec: (s) => db.exec(s) };
  await ensureSchema(adapter);
  // Meniru database yang dibuat versi sebelumnya.
  await db.exec(`
    drop function tambah_foto(int, text, text, text, text, timestamptz, text, int, text);
    alter table foto drop column sha256;
    create function tambah_foto(p_laporan int, p_jenis text, p_file text, p_mime text, p_user text, p_waktu timestamptz, p_catatan text, p_maks_bukti int)
      returns int language sql as 'select 0';
  `);
  const jumlah = async () => (await db.query("select count(*)::int as n from pg_proc where proname = 'tambah_foto'")).rows[0].n;
  assert.equal(await jumlah(), 1);

  await ensureSchema(adapter); // peningkatan
  assert.equal(await jumlah(), 1, 'hanya satu tanda tangan tambah_foto yang tersisa');
  const kolom = await db.query("select 1 from information_schema.columns where table_name = 'foto' and column_name = 'sha256'");
  assert.equal(kolom.rows.length, 1);

  await db.exec("insert into pengguna values ('u1','x','X','warga','s','h')");
  const id = (await db.query("select buat_laporan('u1','Klojen','x',1,-7.9,112.6, now(), '2026-01-01', 3) as id")).rows[0].id;
  const f = await db.query("select tambah_foto($1,'bukti','a.png','image/png','u1', now(), 'c', 3, 'abc123') as id", [id]);
  assert.ok(f.rows[0].id > 0);
  assert.equal((await db.query('select sha256 from foto')).rows[0].sha256, 'abc123');
  await db.close();
});

// ---------- RBAC: peran admin, endpoint administrasi, dan lapisan pertahanan di database ----------

const admin = () => as('admin', 'admin12345');

test('admin: hanya baca data operasional (lihat laporan + nama pelapor), tidak bisa mengubah apa pun', async () => {
  const ad = await admin();
  const list = await ad.get('/api/laporan');
  assert.equal(list.status, 200);
  assert.ok(list.data.every((l) => 'pelapor_nama' in l), 'admin boleh melihat nama pelapor');

  const baru = list.data.find((l) => l.status === 'Baru');
  assert.equal((await ad.post('/api/laporan', valid())).status, 403);
  assert.equal((await ad.patch(`/api/laporan/${baru.id}`, valid())).status, 403);
  assert.equal((await ad.post(`/api/laporan/${baru.id}/status`, { status: 'Diproses' })).status, 403);
  assert.equal((await ad.post(`/api/laporan/${baru.id}/catatan`, { catatan: 'x' })).status, 403);
  for (const jenis of ['bukti', 'sebelum', 'sesudah']) {
    const r = await ad.req('POST', `/api/laporan/${baru.id}/foto?jenis=${jenis}`, { raw: fotoSebelum(), headers: { 'Content-Type': 'image/png' } });
    assert.equal(r.status, 403, `admin unggah ${jenis}`);
  }
  // foto bukti memuat data pribadi → admin tidak berhak; foto sebelum/sesudah boleh
  const { rows } = await app.db.query("SELECT id, jenis FROM foto WHERE jenis IN ('bukti','sebelum') ORDER BY id");
  const bukti = rows.find((f) => f.jenis === 'bukti');
  const sebelum = rows.find((f) => f.jenis === 'sebelum');
  assert.equal((await ad.req('GET', `/api/foto/${bukti.id}`)).status, 403);
  assert.equal((await ad.req('GET', `/api/foto/${sebelum.id}`)).status, 200);
});

test('admin: endpoint administrasi tertutup untuk warga, petugas, dan anonim', async () => {
  const targets = [['GET', '/api/admin/pengguna'], ['GET', '/api/admin/audit'], ['POST', '/api/admin/pengguna'], ['PATCH', '/api/admin/pengguna/u-warga-b']];
  for (const [peran, c] of [['warga', await warga('b')], ['petugas', await petugas()]]) {
    for (const [m, u] of targets) {
      const r = await c.req(m, u, m === 'GET' ? {} : { body: { peran: 'admin', username: 'x', nama: 'x', password: 'abcdefgh' } });
      assert.equal(r.status, 403, `${peran} ${m} ${u}`);
    }
  }
  const anon = new Client();
  for (const [m, u] of targets) assert.equal((await anon.req(m, u, m === 'GET' ? {} : { body: {} })).status, 401, `anon ${m} ${u}`);
});

test('admin: daftar pengguna tidak membocorkan hash/salt password', async () => {
  const ad = await admin();
  const r = await ad.get('/api/admin/pengguna');
  assert.equal(r.status, 200);
  assert.ok(r.data.length >= 4);
  assert.ok(!/pass_hash|pass_salt|hash|salt/i.test(JSON.stringify(r.data)));
  assert.deepEqual(Object.keys(r.data[0]).sort(), ['aktif', 'harus_ganti_password', 'id', 'nama', 'peran', 'username', 'wilayah']);
});

test('admin: membuat akun — validasi, duplikat, password di-hash, akun baru bisa login', async () => {
  const ad = await admin();
  const ok = { username: 'petugas_baru', nama: 'Petugas Baru', peran: 'petugas', password: 'rahasia123' };
  const tolak = async (patch, status, pola) => {
    const r = await ad.post('/api/admin/pengguna', { ...ok, ...patch });
    assert.equal(r.status, status, JSON.stringify(patch));
    if (pola) assert.match(r.data.error, pola);
  };
  await tolak({ password: 'pendek' }, 400, /Password 8–72/);
  await tolak({ password: 'x'.repeat(73) }, 400, /Password 8–72/);
  await tolak({ username: 'Huruf Besar!' }, 400, /Username/);
  await tolak({ username: 'ab' }, 400, /Username/);
  await tolak({ peran: 'superadmin' }, 400, /Peran tidak valid/);
  await tolak({ peran: '__proto__' }, 400, /Peran tidak valid/);
  await tolak({ nama: '<script>x</script>' }, 400, /HTML\/script/);
  await tolak({ nama: '' }, 400, /Nama wajib/);
  await tolak({ username: 'warga_a' }, 409, /Username sudah dipakai/);
  assert.equal((await ad.post('/api/admin/pengguna', { ...ok, id: 'u-warga-a' })).status, 400, 'field tak dikenal (id) ditolak');

  const dibuat = await ad.post('/api/admin/pengguna', ok);
  assert.equal(dibuat.status, 201);
  assert.deepEqual(Object.keys(dibuat.data).sort(), ['id', 'nama', 'peran', 'username', 'wilayah']);

  const { rows } = await app.db.query('SELECT pass_hash, pass_salt FROM pengguna WHERE username = $1', ['petugas_baru']);
  assert.ok(!rows[0].pass_hash.includes('rahasia123') && rows[0].pass_hash.length === 64);

  const baru = await as('petugas_baru', 'rahasia123');
  assert.equal((await baru.get('/api/me')).data.peran, 'petugas');
});

test('admin: mengubah peran berlaku langsung pada sesi yang sedang berjalan; tidak bisa mengubah diri sendiri', async () => {
  const ad = await admin();
  const b = await warga('b');
  const p = await petugas();
  const baruId = (await p.get('/api/laporan?status=Baru')).data[0].id;

  // sebelum: warga B tidak boleh mengubah status
  assert.equal((await b.post(`/api/laporan/${baruId}/status`, { status: 'Diproses' })).status, 403);

  const idB = (await ad.get('/api/admin/pengguna')).data.find((u) => u.username === 'warga_b').id;
  const naik = await ad.patch(`/api/admin/pengguna/${idB}`, { peran: 'petugas' });
  assert.equal(naik.status, 200);
  assert.equal(naik.data.find((u) => u.id === idB).peran, 'petugas');

  // sesi lama warga B kini berperan petugas (peran dibaca dari database di setiap request)
  assert.equal((await b.get('/api/me')).data.peran, 'petugas');
  assert.equal((await b.post(`/api/laporan/${baruId}/status`, { status: 'Diproses' })).status, 403, 'petugas baru belum punya wilayah tugas');
  assert.equal((await ad.req('PUT', `/api/admin/pengguna/${idB}/wilayah`, { body: { kelurahan: ['Klojen', 'Kauman'] } })).status, 200);
  assert.equal((await b.post(`/api/laporan/${baruId}/status`, { status: 'Diproses' })).status, 200);
  assert.equal((await b.post('/api/laporan', valid())).status, 403, 'petugas tidak boleh membuat laporan');

  // kembalikan
  assert.equal((await ad.patch(`/api/admin/pengguna/${idB}`, { peran: 'warga' })).status, 200);
  assert.equal((await b.post(`/api/laporan/${baruId}/catatan`, { catatan: 'x' })).status, 403);

  const idAdmin = (await ad.get('/api/admin/pengguna')).data.find((u) => u.username === 'admin').id;
  const sendiri = await ad.patch(`/api/admin/pengguna/${idAdmin}`, { peran: 'warga' });
  assert.equal(sendiri.status, 400);
  assert.match(sendiri.data.error, /dirinya sendiri/);
  assert.equal((await ad.get('/api/me')).data.peran, 'admin');

  assert.equal((await ad.patch(`/api/admin/pengguna/${idB}`, { peran: 'dewa' })).status, 400);
  assert.equal((await ad.patch(`/api/admin/pengguna/${idB}`, { peran: 'petugas', nama: 'x' })).status, 400, 'hanya peran yang boleh diubah');
  assert.equal((await ad.patch('/api/admin/pengguna/tidak-ada', { peran: 'warga' })).status, 404);
});

test('admin: audit mencatat pembuatan akun dan perubahan peran; hanya admin yang melihat; tidak bisa diubah', async () => {
  const ad = await admin();
  const r = await ad.get('/api/admin/audit');
  assert.equal(r.status, 200);
  const aksi = r.data.map((a) => a.aksi);
  assert.ok(aksi.includes('pengguna.dibuat') && aksi.includes('peran.diubah'));
  const naik = r.data.find((a) => a.aksi === 'peran.diubah' && a.detail === 'warga → petugas');
  assert.equal(naik.sasaran_username, 'warga_b');
  assert.equal(naik.aktor_nama, 'Admin Dinas PU (Dewi)');
  assert.ok(!/pass|hash|salt/i.test(JSON.stringify(r.data)));

  assert.equal((await (await warga('a')).get('/api/admin/audit')).status, 403);
  await assert.rejects(app.db.query('DELETE FROM audit_log'), /tidak dapat diubah atau dihapus/);
  await assert.rejects(app.db.query("UPDATE audit_log SET aksi = 'x'"), /tidak dapat diubah atau dihapus/);
  await assert.rejects(app.db.query('TRUNCATE audit_log'), /tidak dapat diubah atau dihapus/);
});

test('database: fungsi menolak pelaku dengan peran salah walau kode server dilewati (lapisan kedua)', async () => {
  const q = (sql, params) => app.db.query(sql, params);
  const now = new Date().toISOString();
  const { rows: [{ id: baruId }] } = await q("SELECT id FROM laporan WHERE status = 'Baru' AND pelapor_id = 'u-warga-a' ORDER BY id DESC LIMIT 1");

  await assert.rejects(q("SELECT buat_laporan('u-petugas','Klojen','x',1,-7.9,112.6,$1,'2099-01-01',3)", [now]), /BUKAN_WARGA/);
  await assert.rejects(q("SELECT buat_laporan('u-admin','Klojen','x',1,-7.9,112.6,$1,'2099-01-01',3)", [now]), /BUKAN_WARGA/);
  await assert.rejects(q("SELECT edit_laporan($1,'u-petugas','Klojen','x',1,-7.9,112.6)", [baruId]), /BUKAN_WARGA/);
  assert.equal((await q("SELECT edit_laporan($1,'u-warga-b','Klojen','dibajak',1,-7.9,112.6) AS ok", [baruId])).rows[0].ok, false, 'bukan pemilik');
  await assert.rejects(q("SELECT ubah_status($1,'Baru','Diproses','u-warga-a',null,$2)", [baruId, now]), /BUKAN_PETUGAS/);
  await assert.rejects(q("SELECT ubah_status($1,'Baru','Diproses','u-admin',null,$2)", [baruId, now]), /BUKAN_PETUGAS/);
  await assert.rejects(q("SELECT ubah_status($1,'Baru','Diproses','u-petugas-b',null,$2)", [baruId, now]), /DI_LUAR_WILAYAH/);
  await assert.rejects(q("SELECT tambah_catatan($1,'u-petugas-b','x',$2)", [baruId, now]), /DI_LUAR_WILAYAH/);
  await assert.rejects(q("SELECT tambah_foto($1,'sebelum','x4.png','image/png','u-petugas-b',$2,'c',3,'h')", [baruId, now]), /DI_LUAR_WILAYAH/);
  await assert.rejects(q("SELECT tambah_catatan($1,'u-warga-a','x',$2)", [baruId, now]), /BUKAN_PETUGAS/);
  await assert.rejects(q("SELECT tambah_foto($1,'bukti','x1.png','image/png','u-warga-b',$2,'c',3,'h')", [baruId, now]), /BUKAN_PEMILIK/);
  await assert.rejects(q("SELECT tambah_foto($1,'bukti','x2.png','image/png','u-petugas',$2,'c',3,'h')", [baruId, now]), /BUKAN_WARGA/);
  await assert.rejects(q("SELECT tambah_foto($1,'sebelum','x3.png','image/png','u-warga-a',$2,'c',3,'h')", [baruId, now]), /BUKAN_PETUGAS/);
  await assert.rejects(q("SELECT ubah_peran('u-warga-a','u-warga-b','admin',$1)", [now]), /BUKAN_ADMIN/);
  await assert.rejects(q("SELECT ubah_peran('u-petugas','u-warga-b','admin',$1)", [now]), /BUKAN_ADMIN/);
  await assert.rejects(q("SELECT buat_pengguna('u-warga-a','u-x','x_user','X','admin','s','h',$1)", [now]), /BUKAN_ADMIN/);
  await assert.rejects(q("SELECT ubah_peran('u-admin','u-admin','warga',$1)", [now]), /PERAN_SENDIRI/);
  await assert.rejects(q("INSERT INTO pengguna VALUES ('u-z','zz','Z','dewa','s','h')"), /pengguna_peran_check/);

  const tak = (await q("SELECT count(*)::int AS n FROM foto WHERE file IN ('x1.png','x2.png','x3.png')")).rows[0].n;
  assert.equal(tak, 0, 'tidak ada foto tersimpan dari percobaan yang ditolak');
});

test('skema: peningkatan dari versi tanpa peran admin (constraint lama hanya warga/petugas)', async () => {
  const db = await PGlite.create();
  const adapter = { exec: (s) => db.exec(s) };
  await ensureSchema(adapter);
  await db.exec(`
    alter table pengguna drop constraint pengguna_peran_check;
    alter table pengguna add constraint pengguna_peran_check check (peran in ('warga', 'petugas'));
  `);
  await assert.rejects(db.query("insert into pengguna values ('a1','a','A','admin','s','h')"), /pengguna_peran_check/);
  await ensureSchema(adapter); // peningkatan
  await db.query("insert into pengguna values ('a1','a','A','admin','s','h')");
  assert.equal((await db.query("select count(*)::int as n from pengguna where peran = 'admin'")).rows[0].n, 1);
  await db.close();
});

test('skema: fungsi administrasi baru juga tertutup untuk anon/authenticated Supabase', async () => {
  const db = await PGlite.create();
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    grant usage on schema public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;
  `);
  await ensureSchema({ exec: (s) => db.exec(s) });
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`set role ${role}`);
    for (const sql of [
      "select ubah_peran('a','b','admin', now())",
      "select buat_pengguna('a','b','c','d','admin','s','h', now())",
      "select tambah_catatan(1,'a','x', now())",
      "select edit_laporan(1,'a','k','d',1,0,0)",
      'select * from audit_log',
    ]) {
      await assert.rejects(db.query(sql), /permission denied/, `${role}: ${sql}`);
    }
    await db.exec('reset role');
  }
  await db.close();
});

// ---------- akun: ganti/reset password, nonaktif, hapus ----------

const adm = () => as('admin', 'admin12345');
const TEMP = 'sementara123';

async function buatAkun(ad, { username, peran = 'warga', nama = 'Akun Uji', password = TEMP, wilayah }) {
  const r = await ad.post('/api/admin/pengguna', { username, nama, peran, password, ...(wilayah ? { wilayah } : {}) });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data;
}

// Akun baru dibuat admin, login pertama, lalu mengganti password sementara (wajib) agar bisa dipakai.
async function akunSiap(ad, username, opts = {}) {
  const dibuat = await buatAkun(ad, { username, ...opts });
  const c = new Client();
  assert.equal((await c.post('/api/login', { username, password: TEMP })).status, 200);
  assert.equal((await c.post('/api/me/password', { lama: TEMP, baru: 'passbaru-123' })).status, 200);
  c.id = dibuat.id;
  c.username = username;
  return c;
}

test('password: akun baru wajib ganti password; validasi password baru; sesudahnya normal', async () => {
  const ad = await adm();
  await buatAkun(ad, { username: 'wajib_ganti' });
  const c = new Client();
  const l = await c.post('/api/login', { username: 'wajib_ganti', password: TEMP });
  assert.equal(l.status, 200);
  assert.equal(l.data.harus_ganti_password, true);

  // semua endpoint data ditutup, kecuali /api/me dan ganti password
  const tutup = await c.get('/api/laporan');
  assert.equal(tutup.status, 403);
  assert.match(tutup.data.error, /mengganti password/);
  assert.equal((await c.post('/api/laporan', valid())).status, 403);
  assert.equal((await c.get('/api/me')).status, 200);

  const coba = async (body, status, pola) => {
    const r = await c.post('/api/me/password', body);
    assert.equal(r.status, status, JSON.stringify(body));
    if (pola) assert.match(r.data.error, pola);
  };
  await coba({ lama: 'salah-sekali', baru: 'passbaru-123' }, 400, /Password lama salah/);
  await coba({ lama: TEMP, baru: 'pendek' }, 400, /Password baru 8–72/);
  await coba({ lama: TEMP, baru: TEMP }, 400, /harus berbeda/);
  await coba({ lama: TEMP, baru: 'wajib_ganti' }, 400, /username/);
  await coba({ lama: TEMP, baru: 'x'.repeat(73) }, 400, /Password baru 8–72/);
  await coba({ lama: TEMP }, 400);
  assert.equal((await c.get('/api/laporan')).status, 403, 'masih tertutup setelah percobaan gagal');

  await coba({ lama: TEMP, baru: 'passbaru-123' }, 200);
  assert.equal((await c.get('/api/laporan')).status, 200);
  assert.equal((await c.get('/api/me')).data.harus_ganti_password, false);

  assert.equal((await new Client().post('/api/login', { username: 'wajib_ganti', password: TEMP })).status, 401, 'password lama tidak berlaku lagi');
  assert.equal((await new Client().post('/api/login', { username: 'wajib_ganti', password: 'passbaru-123' })).status, 200);
  assert.ok((await ad.get('/api/admin/audit')).data.some((a) => a.aksi === 'password.diganti' && a.aktor_nama === 'Akun Uji'));
});

test('password: ganti password mengeluarkan sesi lain, sesi yang mengganti tetap hidup; percobaan lama-salah dibatasi', async () => {
  const ad = await adm();
  const c1 = await akunSiap(ad, 'uji_sesi');
  const c2 = new Client();
  assert.equal((await c2.post('/api/login', { username: 'uji_sesi', password: 'passbaru-123' })).status, 200);
  assert.equal((await c2.get('/api/me')).status, 200);

  assert.equal((await c1.post('/api/me/password', { lama: 'passbaru-123', baru: 'passlagi-456' })).status, 200);
  assert.equal((await c1.get('/api/me')).status, 200, 'sesi yang mengganti tetap hidup');
  assert.equal((await c2.get('/api/me')).status, 401, 'sesi lain dikeluarkan');

  let last;
  for (let i = 0; i < 6; i++) last = await c1.post('/api/me/password', { lama: 'salah-terus', baru: 'passbaru-789' });
  assert.equal(last.status, 429, 'tebak password lama dibatasi');
});

test('password: reset oleh admin → password sementara sekali tampil, sesi dicabut, wajib ganti, tercatat di audit', async () => {
  const ad = await adm();
  const c = await akunSiap(ad, 'uji_reset');
  assert.equal((await c.get('/api/laporan')).status, 200);

  assert.equal((await (await warga('a')).req('POST', `/api/admin/pengguna/${c.id}/reset-password`, { body: {} })).status, 403);
  assert.equal((await ad.req('POST', '/api/admin/pengguna/tidak-ada/reset-password', { body: {} })).status, 404);
  const idAdmin = (await ad.get('/api/admin/pengguna')).data.find((u) => u.username === 'admin').id;
  const diri = await ad.req('POST', `/api/admin/pengguna/${idAdmin}/reset-password`, { body: {} });
  assert.equal(diri.status, 400);
  assert.match(diri.data.error, /akunnya sendiri/);

  const r = await ad.req('POST', `/api/admin/pengguna/${c.id}/reset-password`, { body: {} });
  assert.equal(r.status, 200);
  assert.match(r.data.password, /^[A-HJ-NP-Za-km-z2-9]{12}$/, '12 karakter tanpa huruf yang mudah tertukar');
  assert.deepEqual(Object.keys(r.data), ['password']);

  assert.equal((await c.get('/api/me')).status, 401, 'sesi lama dicabut');
  assert.equal((await new Client().post('/api/login', { username: 'uji_reset', password: 'passbaru-123' })).status, 401, 'password lama mati');
  const baru = new Client();
  const l = await baru.post('/api/login', { username: 'uji_reset', password: r.data.password });
  assert.equal(l.status, 200);
  assert.equal(l.data.harus_ganti_password, true);
  assert.equal((await baru.get('/api/laporan')).status, 403);
  assert.equal((await baru.post('/api/me/password', { lama: r.data.password, baru: 'passbaru-999' })).status, 200);
  assert.equal((await baru.get('/api/laporan')).status, 200);

  // password sementara tidak boleh tersimpan polos di mana pun (audit, daftar pengguna, DB)
  const audit = await ad.get('/api/admin/audit');
  assert.ok(audit.data.some((a) => a.aksi === 'password.direset' && a.sasaran_username === 'uji_reset'));
  assert.ok(!JSON.stringify(audit.data).includes(r.data.password));
  assert.ok(!JSON.stringify((await ad.get('/api/admin/pengguna')).data).includes(r.data.password));
  const { rows } = await app.db.query('SELECT pass_hash FROM pengguna WHERE username = $1', ['uji_reset']);
  assert.ok(!rows[0].pass_hash.includes(r.data.password));
});

test('akun: nonaktifkan memutus sesi dan login; aktifkan lagi memulihkan; admin tidak bisa menonaktifkan diri sendiri', async () => {
  const ad = await adm();
  const c = await akunSiap(ad, 'uji_aktif');
  assert.equal((await c.get('/api/laporan')).status, 200);

  assert.equal((await (await warga('a')).req('POST', `/api/admin/pengguna/${c.id}/aktif`, { body: { aktif: false } })).status, 403);
  assert.equal((await ad.req('POST', `/api/admin/pengguna/${c.id}/aktif`, { body: { aktif: 'ya' } })).status, 400);
  assert.equal((await ad.req('POST', `/api/admin/pengguna/${c.id}/aktif`, { body: { aktif: false, extra: 1 } })).status, 400);
  const idAdmin = (await ad.get('/api/admin/pengguna')).data.find((u) => u.username === 'admin').id;
  assert.equal((await ad.req('POST', `/api/admin/pengguna/${idAdmin}/aktif`, { body: { aktif: false } })).status, 400);
  assert.equal((await ad.req('POST', '/api/admin/pengguna/tidak-ada/aktif', { body: { aktif: false } })).status, 404);

  const off = await ad.req('POST', `/api/admin/pengguna/${c.id}/aktif`, { body: { aktif: false } });
  assert.equal(off.status, 200);
  assert.equal(off.data.find((u) => u.id === c.id).aktif, false);

  assert.equal((await c.get('/api/me')).status, 401, 'sesi langsung mati');
  const benar = await new Client().post('/api/login', { username: 'uji_aktif', password: 'passbaru-123' });
  assert.equal(benar.status, 403);
  assert.match(benar.data.error, /dinonaktifkan/);
  const salah = await new Client().post('/api/login', { username: 'uji_aktif', password: 'bukan-itu' });
  assert.equal(salah.status, 401, 'password salah tidak membocorkan status akun');
  assert.match(salah.data.error, /Username atau password salah/);

  // lapisan database: akun nonaktif tidak bisa bertindak walau server dilewati
  await assert.rejects(app.db.query("SELECT buat_laporan($1,'Klojen','x',1,-7.9,112.6,now(),'2099-02-02',3)", [c.id]), /BUKAN_WARGA/);

  const on = await ad.req('POST', `/api/admin/pengguna/${c.id}/aktif`, { body: { aktif: true } });
  assert.equal(on.data.find((u) => u.id === c.id).aktif, true);
  assert.equal((await new Client().post('/api/login', { username: 'uji_aktif', password: 'passbaru-123' })).status, 200);

  const aksi = (await ad.get('/api/admin/audit')).data.filter((a) => a.sasaran_username === 'uji_aktif').map((a) => a.aksi);
  assert.ok(aksi.includes('pengguna.dinonaktifkan') && aksi.includes('pengguna.diaktifkan'));
});

test('akun: hapus = anonimisasi; riwayat laporan tetap utuh; akun tidak bisa login; tidak bisa hapus diri sendiri', async () => {
  const ad = await adm();
  const c = await akunSiap(ad, 'uji_hapus');
  const lap = await c.post('/api/laporan', valid({ deskripsi: 'laporan akun yang akan dihapus' }));
  assert.equal(lap.status, 201);
  const idAdmin = (await ad.get('/api/admin/pengguna')).data.find((u) => u.username === 'admin').id;

  assert.equal((await (await petugas()).req('DELETE', `/api/admin/pengguna/${c.id}`)).status, 403);
  assert.equal((await ad.req('DELETE', `/api/admin/pengguna/${idAdmin}`)).status, 400);
  assert.equal((await ad.req('DELETE', '/api/admin/pengguna/tidak-ada')).status, 404);

  const del = await ad.req('DELETE', `/api/admin/pengguna/${c.id}`);
  assert.equal(del.status, 200);
  assert.ok(!del.data.some((u) => u.id === c.id), 'tidak muncul lagi di daftar pengguna');

  assert.equal((await c.get('/api/me')).status, 401);
  assert.equal((await new Client().post('/api/login', { username: 'uji_hapus', password: 'passbaru-123' })).status, 401);
  assert.equal((await ad.req('DELETE', `/api/admin/pengguna/${c.id}`)).status, 404, 'tidak bisa dihapus dua kali');
  assert.equal((await ad.patch(`/api/admin/pengguna/${c.id}`, { peran: 'petugas' })).status, 404);

  const { rows } = await app.db.query('SELECT username, nama, pass_hash, pass_salt, aktif, dihapus_pada FROM pengguna WHERE id = $1', [c.id]);
  assert.match(rows[0].username, /^dihapus_[0-9a-f]{10}$/);
  assert.equal(rows[0].nama, 'Akun dihapus');
  assert.equal(rows[0].pass_hash, '');
  assert.equal(rows[0].aktif, false);
  assert.ok(rows[0].dihapus_pada);

  // riwayat tetap utuh: laporan ada, pelapor tampil sebagai "Akun dihapus" bagi petugas di wilayahnya
  const p = await petugas();
  const detail = await p.get(`/api/laporan/${lap.data.id}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.data.pelapor_nama, 'Akun dihapus');
  assert.ok(detail.data.log.length >= 1);
  const audit = (await ad.get('/api/admin/audit')).data.find((a) => a.aksi === 'pengguna.dihapus');
  assert.equal(audit.detail, 'uji_hapus', 'audit menyimpan username lama untuk keperluan telusur');
});

// ---------- wilayah tugas petugas ----------

test('wilayah: petugas hanya bertindak di kelurahan tugasnya; data pribadi di luar wilayah tersembunyi', async () => {
  const ad = await adm();
  const rina = await petugas();
  const agus = await as('petugas_b', 'petugas123');
  const w = await akunSiap(ad, 'uji_wilayah');
  const klojen = (await w.post('/api/laporan', valid({ kelurahan: 'Klojen', deskripsi: 'di wilayah Rina' }))).data;
  const sukun = (await w.post('/api/laporan', valid({ kelurahan: 'Sukun', deskripsi: 'di wilayah Agus' }))).data;
  for (const id of [klojen.id, sukun.id]) {
    const f = await w.req('POST', `/api/laporan/${id}/foto?jenis=bukti`, { raw: fotoSebelum(), headers: { 'Content-Type': 'image/png' } });
    assert.equal(f.status, 201);
  }

  assert.ok((await rina.get('/api/me')).data.wilayah.includes('Klojen'));
  assert.ok(!(await rina.get('/api/me')).data.wilayah.includes('Sukun'));
  assert.deepEqual((await agus.get('/api/me')).data.wilayah, ['Bandungrejosari', 'Kotalama', 'Sawojajar', 'Sukun']);

  // Rina: di wilayahnya penuh, di luar wilayahnya terbatas
  const rd = (await rina.get(`/api/laporan/${klojen.id}`)).data;
  assert.equal(rd.dapat_diproses, true);
  assert.equal(rd.pelapor_nama, 'Akun Uji');
  assert.equal(rd.foto.filter((f) => f.jenis === 'bukti').length, 1);
  const luar = (await rina.get(`/api/laporan/${sukun.id}`)).data;
  assert.equal(luar.dapat_diproses, false);
  assert.ok(!('pelapor_nama' in luar), 'nama pelapor di luar wilayah disembunyikan');
  assert.equal(luar.foto.filter((f) => f.jenis === 'bukti').length, 0, 'bukti di luar wilayah disembunyikan');
  assert.ok(luar.log.every((l) => l.oleh !== 'Akun Uji'), 'nama pelapor di log juga disembunyikan');
  const buktiSukun = (await app.db.query("SELECT id FROM foto WHERE laporan_id = $1 AND jenis = 'bukti'", [sukun.id])).rows[0].id;
  assert.equal((await rina.req('GET', `/api/foto/${buktiSukun}`)).status, 403);
  assert.equal((await agus.req('GET', `/api/foto/${buktiSukun}`)).status, 200);

  // tindakan operasional di luar wilayah ditolak
  const tolak = async (c, id) => {
    const s = await c.post(`/api/laporan/${id}/status`, { status: 'Diproses' });
    assert.equal(s.status, 403);
    assert.match(s.data.error, /di luar wilayah tugas/);
    assert.equal((await c.post(`/api/laporan/${id}/catatan`, { catatan: 'x' })).status, 403);
    const f = await c.req('POST', `/api/laporan/${id}/foto?jenis=sebelum`, { raw: fotoSebelum(), headers: { 'Content-Type': 'image/png' } });
    assert.equal(f.status, 403);
  };
  await tolak(rina, sukun.id);
  await tolak(agus, klojen.id);

  // filter "wilayah saya"
  const milikRina = (await rina.get('/api/laporan?wilayah=1')).data;
  assert.ok(milikRina.length > 0);
  assert.ok(milikRina.some((l) => l.id === klojen.id) && !milikRina.some((l) => l.id === sukun.id));
  const milikAgus = (await agus.get('/api/laporan?wilayah=1')).data;
  assert.ok(milikAgus.some((l) => l.id === sukun.id) && !milikAgus.some((l) => l.id === klojen.id));
  assert.ok((await w.get('/api/laporan?wilayah=1')).data.length > (milikRina.length), 'warga mengabaikan filter wilayah');

  // di wilayah sendiri: boleh
  assert.equal((await rina.post(`/api/laporan/${klojen.id}/status`, { status: 'Diproses', catatan: 'oke' })).status, 200);
  assert.equal((await agus.post(`/api/laporan/${sukun.id}/catatan`, { catatan: 'survei' })).status, 201);
});

test('wilayah: admin mengatur wilayah (berlaku langsung), validasi, dan perubahan peran membersihkan wilayah', async () => {
  const ad = await adm();
  const idRina = (await ad.get('/api/admin/pengguna')).data.find((u) => u.username === 'petugas').id;
  const asli = (await ad.get('/api/admin/pengguna')).data.find((u) => u.id === idRina).wilayah;

  const w = await akunSiap(ad, 'uji_wil2');
  const sukun = (await w.post('/api/laporan', valid({ kelurahan: 'Sukun', deskripsi: 'tes atur wilayah' }))).data;
  const rina = await petugas();
  assert.equal((await rina.post(`/api/laporan/${sukun.id}/status`, { status: 'Diproses' })).status, 403);

  const put = (id, body) => ad.req('PUT', `/api/admin/pengguna/${id}/wilayah`, { body });
  assert.equal((await put(idRina, { kelurahan: ['Klojen', 'Tidak Ada'] })).status, 400);
  assert.equal((await put(idRina, { kelurahan: 'Klojen' })).status, 400);
  assert.equal((await put(idRina, { kelurahan: [1] })).status, 400);
  assert.equal((await put(idRina, { kelurahan: ['Klojen'], lain: 1 })).status, 400);
  assert.equal((await put(idRina, {})).status, 400);
  assert.equal((await put('tidak-ada', { kelurahan: ['Klojen'] })).status, 404);
  assert.equal((await (await warga('a')).req('PUT', `/api/admin/pengguna/${idRina}/wilayah`, { body: { kelurahan: [] } })).status, 403);
  assert.equal((await (await petugas()).req('PUT', `/api/admin/pengguna/${idRina}/wilayah`, { body: { kelurahan: [] } })).status, 403);
  const idWarga = (await ad.get('/api/admin/pengguna')).data.find((u) => u.username === 'warga_a').id;
  const bukanPetugas = await put(idWarga, { kelurahan: ['Klojen'] });
  assert.equal(bukanPetugas.status, 400);
  assert.match(bukanPetugas.data.error, /hanya untuk akun petugas/i);

  // duplikat dibuang; berlaku seketika pada sesi yang sedang berjalan
  const ok = await put(idRina, { kelurahan: [...asli, 'Sukun', 'Sukun'] });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.find((u) => u.id === idRina).wilayah.filter((k) => k === 'Sukun').length, 1);
  assert.equal((await rina.post(`/api/laporan/${sukun.id}/status`, { status: 'Diproses' })).status, 200, 'berlaku langsung tanpa login ulang');

  // petugas tanpa wilayah: tidak bisa mengerjakan apa pun
  assert.equal((await put(idRina, { kelurahan: [] })).status, 200);
  const baru = (await w.post('/api/laporan', valid({ kelurahan: 'Klojen', deskripsi: 'wilayah kosong' }))).data;
  assert.equal((await rina.post(`/api/laporan/${baru.id}/catatan`, { catatan: 'x' })).status, 403);
  assert.deepEqual((await rina.get('/api/laporan?wilayah=1')).data, []);

  // pulihkan wilayah asli supaya tes lain tidak terpengaruh
  assert.equal((await put(idRina, { kelurahan: asli })).status, 200);

  // petugas baru dengan wilayah saat dibuat; wilayah untuk non-petugas ditolak; ganti peran membersihkan wilayah
  const dibuat = await buatAkun(ad, { username: 'uji_petugas_w', peran: 'petugas', wilayah: ['Klojen', 'Dinoyo'] });
  assert.deepEqual(dibuat.wilayah, ['Klojen', 'Dinoyo']);
  const gagal = await ad.post('/api/admin/pengguna', { username: 'uji_warga_w', nama: 'X', peran: 'warga', password: TEMP, wilayah: ['Klojen'] });
  assert.equal(gagal.status, 400);
  assert.equal((await ad.post('/api/admin/pengguna', { username: 'uji_p_w2', nama: 'X', peran: 'petugas', password: TEMP, wilayah: ['Mars'] })).status, 400);
  const turun = await ad.patch(`/api/admin/pengguna/${dibuat.id}`, { peran: 'warga' });
  assert.deepEqual(turun.data.find((u) => u.id === dibuat.id).wilayah, [], 'wilayah dihapus saat bukan petugas lagi');
  assert.ok((await ad.get('/api/admin/audit')).data.some((a) => a.aksi === 'wilayah.diatur'));
});

test('database: fungsi akun dan wilayah menolak pelaku yang salah (lapisan kedua)', async () => {
  const q = (sql, params) => app.db.query(sql, params);
  const now = new Date().toISOString();
  const { rows: [{ id: wargaId }] } = await q("SELECT id FROM pengguna WHERE username = 'warga_a'");
  await assert.rejects(q("SELECT ubah_aktif($1,'u-warga-b',false,$2)", [wargaId, now]), /BUKAN_ADMIN/);
  await assert.rejects(q("SELECT ubah_aktif('u-petugas','u-warga-b',false,$1)", [now]), /BUKAN_ADMIN/);
  await assert.rejects(q("SELECT hapus_pengguna('u-petugas','u-warga-b',$1)", [now]), /BUKAN_ADMIN/);
  await assert.rejects(q("SELECT reset_password('u-warga-a','u-warga-b','s','h',$1)", [now]), /BUKAN_ADMIN/);
  await assert.rejects(q("SELECT atur_wilayah('u-petugas','u-petugas-b',ARRAY['Klojen'],$1)", [now]), /BUKAN_ADMIN/);
  await assert.rejects(q("SELECT ubah_aktif('u-admin','u-admin',false,$1)", [now]), /AKUN_SENDIRI/);
  await assert.rejects(q("SELECT hapus_pengguna('u-admin','u-admin',$1)", [now]), /AKUN_SENDIRI/);
  await assert.rejects(q("SELECT reset_password('u-admin','u-admin','s','h',$1)", [now]), /AKUN_SENDIRI/);
  await assert.rejects(q("SELECT atur_wilayah('u-admin','u-warga-a',ARRAY['Klojen'],$1)", [now]), /BUKAN_PETUGAS_TARGET/);
  await assert.rejects(q("SELECT atur_wilayah('u-admin','tidak-ada',ARRAY['Klojen'],$1)", [now]), /TIDAK_ADA/);
  await assert.rejects(q("SELECT ganti_password('tidak-ada','s','h',$1)", [now]), /AKUN_NONAKTIF/);
  // tidak ada perubahan tersisa dari percobaan yang ditolak
  const { rows } = await q("SELECT aktif, dihapus_pada FROM pengguna WHERE id = 'u-warga-b'");
  assert.equal(rows[0].aktif, true);
  assert.equal(rows[0].dihapus_pada, null);
});

test('skema: peningkatan dari versi tanpa status akun & wilayah; fungsi baru tertutup untuk anon/authenticated', async () => {
  const db = await PGlite.create();
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    grant usage on schema public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;
  `);
  const adapter = { exec: (s) => db.exec(s) };
  await ensureSchema(adapter);
  // meniru database versi sebelumnya
  await db.exec(`
    drop table petugas_wilayah;
    alter table pengguna drop column aktif; alter table pengguna drop column dihapus_pada; alter table pengguna drop column harus_ganti_password;
  `);
  await ensureSchema(adapter); // peningkatan
  await db.exec("insert into pengguna (id, username, nama, peran, pass_salt, pass_hash) values ('a1','a','A','admin','s','h'), ('p1','p','P','petugas','s','h')");
  const r = await db.query("select aktif, harus_ganti_password, dihapus_pada from pengguna where id = 'a1'");
  assert.deepEqual(r.rows[0], { aktif: true, harus_ganti_password: false, dihapus_pada: null });
  await db.query("select atur_wilayah('a1','p1',ARRAY['Klojen','Klojen','Sukun'], now())");
  assert.equal((await db.query("select count(*)::int as n from petugas_wilayah")).rows[0].n, 2);

  for (const role of ['anon', 'authenticated']) {
    await db.exec(`set role ${role}`);
    for (const sql of [
      "select ubah_aktif('a1','p1',false, now())", "select hapus_pengguna('a1','p1', now())", "select reset_password('a1','p1','s','h', now())",
      "select ganti_password('p1','s','h', now())", "select atur_wilayah('a1','p1',ARRAY['Klojen'], now())", "select peran_aktif('a1')", "select petugas_di_wilayah('p1', 1)",
      'select * from petugas_wilayah',
    ]) {
      await assert.rejects(db.query(sql), /permission denied/, `${role}: ${sql}`);
    }
    await db.exec('reset role');
  }
  await db.close();
});

// ---------- sesi & pembatas di database (dasar untuk serverless) ----------

test('sesi: tersimpan di database sebagai hash (bukan token), terhapus saat logout, dan pembatas login tercatat', async () => {
  const c = new Client();
  const l = await c.post('/api/login', { username: 'warga_b', password: 'warga123' });
  assert.equal(l.status, 200);
  const token = c.cookie.split('=')[1];
  assert.match(token, /^[0-9a-f]{64}$/);

  const hash = crypto.createHash('sha256').update(token).digest('hex');
  const { rows } = await app.db.query('SELECT token_hash, user_id, exp FROM sesi WHERE token_hash = $1', [hash]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].user_id, 'u-warga-b');
  assert.equal((await app.db.query('SELECT count(*)::int AS n FROM sesi WHERE token_hash = $1', [token])).rows[0].n, 0, 'token asli tidak boleh tersimpan');

  assert.equal((await c.get('/api/me')).status, 200);
  assert.equal((await c.post('/api/logout')).status, 200);
  assert.equal((await app.db.query('SELECT count(*)::int AS n FROM sesi WHERE token_hash = $1', [hash])).rows[0].n, 0);
  assert.equal((await c.get('/api/me')).status, 401);

  // token berbentuk aneh tidak menyentuh database dan ditolak
  const aneh = new Client();
  aneh.cookie = "sid=' OR 1=1 --";
  assert.equal((await aneh.get('/api/me')).status, 401);

  const gagal = await new Client().post('/api/login', { username: 'tidak_ada_xx', password: 'x' });
  assert.equal(gagal.status, 401);
  const { rows: b } = await app.db.query("SELECT jumlah FROM batas_percobaan WHERE kunci LIKE '%|tidak_ada_xx'");
  assert.equal(b[0].jumlah, 1);
});
