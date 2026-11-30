// Kebijakan akses SATU-SATUNYA di sini. Handler di app.js tidak boleh memeriksa peran secara langsung;
// mereka memanggil authorize()/can(). Ada dua lapis:
//   1. RBAC  : peran → aksi yang boleh (IZIN)
//   2. Kondisi: aturan per sumber daya, mis. kepemilikan, status laporan, dan wilayah tugas petugas (KONDISI)
// Database menegakkan lagi cek peran, status akun, dan wilayah di fungsi (supabase/schema.sql) sebagai lapisan kedua.
import { HttpError } from './validate.js';

export const PERAN = ['warga', 'petugas', 'admin'];

// Matriks RBAC. Prinsip hak minimum: admin mengelola akun dan membaca, tidak mengubah data operasional.
export const IZIN = {
  warga: [
    'laporan:lihat', 'laporan:buat', 'laporan:edit',
    'foto:lihat', 'foto:bukti:unggah', 'foto:bukti:lihat',
    'akun:ganti-password',
  ],
  petugas: [
    'laporan:lihat', 'laporan:status', 'laporan:catatan',
    'foto:lihat', 'foto:bukti:lihat', 'foto:sebelum:unggah', 'foto:sesudah:unggah',
    'pelapor:lihat',
    'akun:ganti-password',
  ],
  admin: [
    'laporan:lihat', 'foto:lihat', 'pelapor:lihat',
    'pengguna:kelola', 'pengguna:aktif', 'pengguna:hapus', 'pengguna:reset-password', 'pengguna:wilayah',
    'audit:lihat',
    'akun:ganti-password',
  ],
};

export const AKSI = [...new Set(Object.values(IZIN).flat())];

const pemilik = (user, r) => r?.pelapor_id === user.id;
const tolak = (status, message) => ({ status, message });
const pertama = (...fns) => (u, r) => { for (const f of fns) { const k = f(u, r); if (k) return k; } return null; };

// Petugas hanya boleh bertindak di kelurahan yang ditugaskan kepadanya. Tanpa wilayah = tanpa akses operasional.
const diWilayah = (u, r) =>
  u.peran === 'petugas' && !(Array.isArray(u.wilayah) && r?.kelurahan && u.wilayah.includes(r.kelurahan))
    ? tolak(403, 'Laporan ini di luar wilayah tugas Anda')
    : null;

// Aturan tambahan per aksi; mengembalikan null bila lolos, atau { status, message }.
// `r` adalah sumber daya (baris laporan, atau foto beserta pelapor_id dan kelurahan laporannya).
export const KONDISI = {
  'laporan:edit': (u, r) =>
    !pemilik(u, r) ? tolak(403, 'Anda hanya dapat mengedit laporan milik sendiri')
    : r.status !== 'Baru' ? tolak(403, 'Laporan sudah diproses dan tidak dapat diedit')
    : null,
  'foto:bukti:unggah': (u, r) =>
    !pemilik(u, r) ? tolak(403, 'Anda hanya dapat menambah bukti pada laporan milik sendiri')
    : r.status !== 'Baru' ? tolak(403, 'Foto bukti hanya dapat ditambahkan saat laporan berstatus Baru')
    : null,
  // Foto bukti bisa memuat wajah/plat nomor: warga hanya boleh melihat miliknya; petugas hanya di wilayahnya.
  'foto:bukti:lihat': (u, r) => (u.peran === 'warga' && !pemilik(u, r) ? tolak(403, 'Anda tidak berhak melihat foto ini') : diWilayah(u, r)),
  // Nama pelapor adalah data pribadi: petugas hanya melihatnya di wilayahnya; admin melihat semua (kelola akun).
  'pelapor:lihat': diWilayah,
  'laporan:status': diWilayah,
  'laporan:catatan': diWilayah,
  'foto:sebelum:unggah': diWilayah,
  'foto:sesudah:unggah': pertama(diWilayah, (_u, r) =>
    r.status === 'Baru' ? tolak(400, 'Foto sesudah hanya dapat diunggah saat status Diproses atau Selesai') : null),
};

// Hanya petugas yang terikat wilayah tugas (dipakai untuk menyaring daftar "wilayah saya").
export const punyaWilayahTugas = (user) => user?.peran === 'petugas';

function pesanPeran(aksi) {
  const boleh = PERAN.filter((p) => IZIN[p].includes(aksi));
  return boleh.length === 1 ? `Hanya ${boleh[0]} yang diizinkan` : 'Peran Anda tidak diizinkan melakukan aksi ini';
}

// Keputusan lengkap: { allow, status?, message? }.
export function keputusan(user, aksi, resource) {
  // hasOwn: nama peran/aksi seperti "__proto__" atau "constructor" tidak boleh mengambil properti prototipe.
  const diizinkan = !!user && typeof user.peran === 'string' && Object.hasOwn(IZIN, user.peran) && IZIN[user.peran].includes(aksi);
  if (!diizinkan) return { allow: false, status: 403, message: pesanPeran(aksi) };
  const kondisi = Object.hasOwn(KONDISI, aksi) ? KONDISI[aksi](user, resource) : null;
  return kondisi ? { allow: false, ...kondisi } : { allow: true };
}

export const can = (user, aksi, resource) => keputusan(user, aksi, resource).allow;

export function authorize(user, aksi, resource) {
  const k = keputusan(user, aksi, resource);
  if (!k.allow) throw new HttpError(k.status, k.message);
}
