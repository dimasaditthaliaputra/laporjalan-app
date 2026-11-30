// Seluruh akses data lewat sini. Query memakai parameter ($1, $2, ...), tidak pernah menyambung string dari input.
import { HttpError, MAX_BUKTI } from './validate.js';

const iso = (v) => (v instanceof Date ? v.toISOString() : v);
const withTime = (r, ...keys) => {
  if (!r) return r;
  const out = { ...r };
  for (const k of keys) out[k] = iso(out[k]);
  return out;
};

// Kode galat dicocokkan sebagai KATA UTUH (\b): "BUKAN_PETUGAS" tidak boleh cocok dengan "BUKAN_PETUGAS_TARGET".
const kode = (pesan, c) => new RegExp(`\\b${c}\\b`).test(pesan);

// Pesan RAISE EXCEPTION dari fungsi di supabase/schema.sql → error HTTP yang ramah.
function translate(err, ctx = {}) {
  const m = String(err?.message ?? '');
  if (kode(m, 'KUOTA_HARIAN')) return new HttpError(429, `Batas ${ctx.maxPerHari} laporan per hari tercapai`);
  if (kode(m, 'STATUS_BERUBAH')) return new HttpError(409, 'Status laporan sudah berubah. Muat ulang halaman.');
  if (kode(m, 'FOTO_SESUDAH')) return new HttpError(400, 'Unggah foto sesudah terlebih dahulu');
  if (kode(m, 'MAKS_BUKTI')) return new HttpError(400, `Maksimal ${MAX_BUKTI} foto bukti`);
  if (kode(m, 'BUKAN_BARU')) return new HttpError(403, 'Foto bukti hanya dapat ditambahkan saat laporan berstatus Baru');
  if (kode(m, 'SESUDAH_BARU')) return new HttpError(400, 'Foto sesudah hanya dapat diunggah saat status Diproses atau Selesai');
  if (kode(m, 'TIDAK_ADA')) return new HttpError(404, 'Data tidak ditemukan');
  // Lapisan kedua: fungsi database menolak pelaku dengan peran yang salah walau kode server keliru.
  if (kode(m, 'BUKAN_WARGA')) return new HttpError(403, 'Hanya warga yang diizinkan');
  if (kode(m, 'BUKAN_PETUGAS')) return new HttpError(403, 'Hanya petugas yang diizinkan');
  if (kode(m, 'BUKAN_ADMIN')) return new HttpError(403, 'Hanya admin yang diizinkan');
  if (kode(m, 'BUKAN_PEMILIK')) return new HttpError(403, 'Anda hanya dapat menambah bukti pada laporan milik sendiri');
  if (kode(m, 'PERAN_SENDIRI')) return new HttpError(400, 'Admin tidak dapat mengubah peran dirinya sendiri');
  if (kode(m, 'PERAN_TIDAK_VALID')) return new HttpError(400, 'Peran tidak valid');
  if (kode(m, 'PENGGUNA_ADA')) return new HttpError(409, 'Username sudah dipakai');
  if (kode(m, 'AKUN_SENDIRI')) return new HttpError(400, 'Admin tidak dapat melakukan ini pada akunnya sendiri');
  if (kode(m, 'AKUN_NONAKTIF')) return new HttpError(403, 'Akun tidak aktif');
  if (kode(m, 'DI_LUAR_WILAYAH')) return new HttpError(403, 'Laporan ini di luar wilayah tugas Anda');
  if (kode(m, 'BUKAN_PETUGAS_TARGET')) return new HttpError(400, 'Wilayah hanya untuk akun petugas');
  return err;
}

export function createStore(db) {
  const q = async (sql, params = []) => (await db.query(sql, params)).rows;
  const one = async (sql, params = []) => (await q(sql, params))[0] ?? null;
  const guard = async (fn, ctx) => {
    try { return await fn(); } catch (err) { throw translate(err, ctx); }
  };

  const LAPORAN_SELECT =
    'SELECT l.*, u.nama AS pelapor_nama FROM laporan l JOIN pengguna u ON u.id = l.pelapor_id';

  return {
    countUsers: async () => (await one('SELECT count(*)::int AS n FROM pengguna')).n,
    userByUsername: (username) => one('SELECT * FROM pengguna WHERE username = $1', [username]),
    // Hanya akun aktif dan belum dihapus; membawa wilayah tugas (daftar kosong untuk non-petugas).
    userById: (id) => one(
      `SELECT p.id, p.nama, p.peran, p.harus_ganti_password,
              COALESCE(array_agg(w.kelurahan ORDER BY w.kelurahan) FILTER (WHERE w.kelurahan IS NOT NULL), '{}') AS wilayah
         FROM pengguna p LEFT JOIN petugas_wilayah w ON w.petugas_id = p.id
        WHERE p.id = $1 AND p.aktif AND p.dihapus_pada IS NULL
        GROUP BY p.id`,
      [id],
    ),

    // ---------- sesi login (di database; hanya hash token yang disimpan) ----------
    buatSesi: (tokenHash, userId, exp) => q('INSERT INTO sesi (token_hash, user_id, exp) VALUES ($1,$2,$3)', [tokenHash, userId, exp.toISOString()]),
    hapusSesi: (tokenHash) => q('DELETE FROM sesi WHERE token_hash = $1', [tokenHash]),
    cabutSesi: (userId, kecualiHash = null) => q('DELETE FROM sesi WHERE user_id = $1 AND ($2::text IS NULL OR token_hash <> $2)', [userId, kecualiHash]),
    bersihkanSesi: (sekarang) => q('DELETE FROM sesi WHERE exp <= $1', [sekarang.toISOString()]),
    // Pengguna pemilik sesi yang masih berlaku; null bila sesi tidak ada/kedaluwarsa atau akun nonaktif/dihapus.
    userBySesi: (tokenHash, sekarang) => one(
      `SELECT p.id, p.nama, p.peran, p.harus_ganti_password,
              COALESCE(array_agg(w.kelurahan ORDER BY w.kelurahan) FILTER (WHERE w.kelurahan IS NOT NULL), '{}') AS wilayah
         FROM sesi s JOIN pengguna p ON p.id = s.user_id LEFT JOIN petugas_wilayah w ON w.petugas_id = p.id
        WHERE s.token_hash = $1 AND s.exp > $2 AND p.aktif AND p.dihapus_pada IS NULL
        GROUP BY p.id`,
      [tokenHash, sekarang.toISOString()],
    ),

    // ---------- pembatas percobaan (lintas instance) ----------
    async terblokir(kunci, sekarang, maks) {
      const r = await one('SELECT jumlah FROM batas_percobaan WHERE kunci = $1 AND reset_pada > $2', [kunci, sekarang.toISOString()]);
      return !!r && r.jumlah >= maks;
    },
    catatGagal: (kunci, sekarang, jendelaMs) => q(
      `INSERT INTO batas_percobaan (kunci, jumlah, reset_pada) VALUES ($1, 1, $3)
       ON CONFLICT (kunci) DO UPDATE SET
         jumlah = CASE WHEN batas_percobaan.reset_pada > $2 THEN batas_percobaan.jumlah + 1 ELSE 1 END,
         reset_pada = CASE WHEN batas_percobaan.reset_pada > $2 THEN batas_percobaan.reset_pada ELSE $3 END`,
      [kunci, sekarang.toISOString(), new Date(sekarang.getTime() + jendelaMs).toISOString()],
    ),
    hapusGagal: (kunci) => q('DELETE FROM batas_percobaan WHERE kunci = $1', [kunci]),

    async laporanById(id) {
      return withTime(await one(`${LAPORAN_SELECT} WHERE l.id = $1`, [id]), 'tanggal');
    },

    async listLaporan({ status, kelurahan, pelaporId, wilayah }) {
      const where = [];
      const params = [];
      if (kelurahan) { params.push(kelurahan); where.push(`l.kelurahan = $${params.length}`); }
      if (status) { params.push(status); where.push(`l.status = $${params.length}`); }
      if (pelaporId) { params.push(pelaporId); where.push(`l.pelapor_id = $${params.length}`); }
      if (wilayah) { params.push(wilayah); where.push(`l.kelurahan = ANY($${params.length})`); }
      const rows = await q(`${LAPORAN_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY l.id DESC`, params);
      return rows.map((r) => withTime(r, 'tanggal'));
    },

    // Kuota + insert + log dilakukan atomik di fungsi database.
    buatLaporan: (pelaporId, d, waktu, hari, maxPerHari) =>
      guard(async () => (await one(
        'SELECT buat_laporan($1,$2,$3,$4,$5,$6,$7,$8,$9) AS id',
        [pelaporId, d.kelurahan, d.deskripsi, d.keparahan, d.latitude, d.longitude, waktu.toISOString(), hari, maxPerHari],
      )).id, { maxPerHari }),

    // Hanya berhasil untuk warga pemilik selama status masih "Baru" (dicek di dalam fungsi database).
    updateLaporanBaru: (id, userId, d) =>
      guard(async () => (await one(
        'SELECT edit_laporan($1,$2,$3,$4,$5,$6,$7) AS ok',
        [id, userId, d.kelurahan, d.deskripsi, d.keparahan, d.latitude, d.longitude],
      )).ok),

    ubahStatus: (id, dari, ke, aktorId, catatan, waktu) =>
      guard(() => q('SELECT ubah_status($1,$2,$3,$4,$5,$6)', [id, dari, ke, aktorId, catatan || null, waktu.toISOString()])),

    tambahCatatan: (id, aktorId, catatan, waktu) =>
      guard(() => q('SELECT tambah_catatan($1,$2,$3,$4)', [id, aktorId, catatan, waktu.toISOString()])),

    // ---- administrasi (semua lewat fungsi database yang memverifikasi aktor admin + menulis audit_log) ----
    listPengguna: () => q(
      `SELECT p.id, p.username, p.nama, p.peran, p.aktif, p.harus_ganti_password,
              COALESCE(array_agg(w.kelurahan ORDER BY w.kelurahan) FILTER (WHERE w.kelurahan IS NOT NULL), '{}') AS wilayah
         FROM pengguna p LEFT JOIN petugas_wilayah w ON w.petugas_id = p.id
        WHERE p.dihapus_pada IS NULL
        GROUP BY p.id ORDER BY p.peran, p.username`,
    ),
    // Untuk verifikasi password lama saat ganti password (tidak pernah dikirim ke klien).
    passwordRow: (id) => one('SELECT id, username, pass_salt, pass_hash FROM pengguna WHERE id = $1 AND aktif AND dihapus_pada IS NULL', [id]),
    ubahAktif: (aktorId, targetId, aktif, waktu) =>
      guard(() => q('SELECT ubah_aktif($1,$2,$3,$4)', [aktorId, targetId, aktif, waktu.toISOString()])),
    hapusPengguna: (aktorId, targetId, waktu) =>
      guard(() => q('SELECT hapus_pengguna($1,$2,$3)', [aktorId, targetId, waktu.toISOString()])),
    resetPassword: (aktorId, targetId, { salt, hash }, waktu) =>
      guard(() => q('SELECT reset_password($1,$2,$3,$4,$5)', [aktorId, targetId, salt, hash, waktu.toISOString()])),
    gantiPassword: (userId, { salt, hash }, waktu) =>
      guard(() => q('SELECT ganti_password($1,$2,$3,$4)', [userId, salt, hash, waktu.toISOString()])),
    aturWilayah: (aktorId, targetId, kelurahan, waktu) =>
      guard(() => q('SELECT atur_wilayah($1,$2,$3,$4)', [aktorId, targetId, kelurahan, waktu.toISOString()])),
    buatPengguna: (aktorId, p, waktu) =>
      guard(() => q('SELECT buat_pengguna($1,$2,$3,$4,$5,$6,$7,$8)', [aktorId, p.id, p.username, p.nama, p.peran, p.salt, p.hash, waktu.toISOString()])),
    ubahPeran: (aktorId, targetId, peran, waktu) =>
      guard(() => q('SELECT ubah_peran($1,$2,$3,$4)', [aktorId, targetId, peran, waktu.toISOString()])),
    async listAudit(limit = 100) {
      return (await q(
        `SELECT a.id, a.waktu, a.aksi, a.sasaran, a.detail, u.nama AS aktor_nama, s.username AS sasaran_username
         FROM audit_log a JOIN pengguna u ON u.id = a.aktor_id LEFT JOIN pengguna s ON s.id = a.sasaran
         ORDER BY a.id DESC LIMIT $1`,
        [limit],
      )).map((r) => withTime(r, 'waktu'));
    },

    tambahFoto: (laporanId, jenis, file, mime, userId, waktu, catatan, sha256) =>
      guard(async () => (await one(
        'SELECT tambah_foto($1,$2,$3,$4,$5,$6,$7,$8,$9) AS id',
        [laporanId, jenis, file, mime, userId, waktu.toISOString(), catatan, MAX_BUKTI, sha256],
      )).id),

    fotoByLaporan: async (laporanId) =>
      (await q('SELECT id, jenis, waktu, diunggah_oleh FROM foto WHERE laporan_id = $1 ORDER BY id', [laporanId])).map((r) => withTime(r, 'waktu')),

    // Termasuk pelapor_id laporan induk untuk pemeriksaan izin (tidak pernah dikirim ke klien).
    fotoById: (id) =>
      one('SELECT f.*, l.pelapor_id, l.kelurahan FROM foto f JOIN laporan l ON l.id = f.laporan_id WHERE f.id = $1', [id]),

    logByLaporan: async (laporanId) =>
      (await q(
        `SELECT g.id, g.waktu, g.jenis, g.status_dari, g.status_ke, g.catatan, g.foto_id, u.nama AS aktor_nama, u.peran AS aktor_peran
         FROM log_pengerjaan g JOIN pengguna u ON u.id = g.aktor_id WHERE g.laporan_id = $1 ORDER BY g.id`,
        [laporanId],
      )).map((r) => withTime(r, 'waktu')),
  };
}
