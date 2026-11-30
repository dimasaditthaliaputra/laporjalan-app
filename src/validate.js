// Semua validasi input ada di sini. Server tidak pernah mempercayai data dari browser.

// Kelurahan di Kota Malang (kelima kecamatan: Klojen, Blimbing, Lowokwaru, Sukun, Kedungkandang).
export const KELURAHAN = [
  'Bandungrejosari', 'Blimbing', 'Dinoyo', 'Kauman', 'Klojen', 'Kotalama',
  'Oro-oro Dowo', 'Rampal Celaket', 'Sawojajar', 'Sukoharjo', 'Sukun', 'Sumbersari',
];

// Kotak batas Kota Malang; laporan di luar kotak ini ditolak. Pusat peta: Alun-Alun Kota Malang.
export const BOUNDS = { latMin: -8.06, latMax: -7.91, lngMin: 112.58, lngMax: 112.7 };
export const CENTER = [-7.9797, 112.6304];

export const STATUS = ['Baru', 'Diproses', 'Selesai'];
export const MAX_LAPORAN_PER_HARI = 3;
export const MAX_DESKRIPSI = 500;
export const MAX_CATATAN = 300;
export const MAX_FOTO_BYTES = 2 * 1024 * 1024;
export const MAX_BUKTI = 3;
export const FOTO_JENIS = ['bukti', 'sebelum', 'sesudah'];

const HTML_PATTERN = /[<>]/;
const LAPORAN_FIELDS = ['kelurahan', 'deskripsi', 'keparahan', 'latitude', 'longitude'];

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const bad = (message) => new HttpError(400, message);

function cleanText(value, { label, max, required }) {
  if (value === undefined || value === null) {
    if (required) throw bad(`${label} wajib diisi`);
    return '';
  }
  if (typeof value !== 'string') throw bad(`${label} harus berupa teks`);
  const text = value.trim();
  if (!text) {
    if (required) throw bad(`${label} wajib diisi`);
    return '';
  }
  if ([...text].length > max) throw bad(`${label} maksimal ${max} karakter`);
  if (HTML_PATTERN.test(text)) throw bad(`${label} tidak boleh berisi HTML/script`);
  return text;
}

export function validateDeskripsi(value) {
  return cleanText(value, { label: 'Deskripsi', max: MAX_DESKRIPSI, required: true });
}

const USERNAME_RE = /^[a-z0-9_]{3,32}$/;

// Daftar kelurahan untuk wilayah tugas petugas: harus berisi kelurahan yang dikenal, tanpa duplikat.
export function validateWilayah(value) {
  if (!Array.isArray(value) || value.length > KELURAHAN.length) throw bad('Wilayah harus berupa daftar kelurahan');
  const unik = [...new Set(value)];
  for (const k of unik) if (typeof k !== 'string' || !KELURAHAN.includes(k)) throw bad('Kelurahan tidak dikenal dalam daftar wilayah');
  return unik;
}

// Password baru (ganti sendiri). Tidak boleh sama dengan password lama atau username.
export function validatePasswordBaru(baru, { lama, username }) {
  if (typeof baru !== 'string' || baru.length < 8 || baru.length > 72) throw bad('Password baru 8–72 karakter');
  if (baru === lama) throw bad('Password baru harus berbeda dari password lama');
  if (baru.toLowerCase() === String(username).toLowerCase()) throw bad('Password tidak boleh sama dengan username');
  return baru;
}

// Data akun baru dari admin. Password minimal 8 karakter (dibatasi 72 agar hashing tidak disalahgunakan).
export function validatePengguna(body, peranValid) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad('Data tidak valid');
  for (const key of Object.keys(body)) {
    if (!['username', 'nama', 'peran', 'password', 'wilayah'].includes(key)) throw bad(`Field tidak dikenal: ${key.slice(0, 30)}`);
  }
  const { username, peran, password } = body;
  if (typeof username !== 'string' || !USERNAME_RE.test(username)) throw bad('Username 3–32 karakter: huruf kecil, angka, atau _');
  const nama = cleanText(body.nama, { label: 'Nama', max: 60, required: true });
  if (!peranValid.includes(peran)) throw bad('Peran tidak valid');
  if (typeof password !== 'string' || password.length < 8 || password.length > 72) throw bad('Password 8–72 karakter');
  let wilayah = [];
  if (body.wilayah !== undefined) {
    if (peran !== 'petugas') throw bad('Wilayah hanya untuk akun petugas');
    wilayah = validateWilayah(body.wilayah);
  }
  return { username, nama, peran, password, wilayah };
}

export function validateCatatan(value, { required = false } = {}) {
  return cleanText(value, { label: 'Catatan', max: MAX_CATATAN, required });
}

export function validateLaporan(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad('Data tidak valid');

  // Warga tidak boleh menentukan status/pelapor sendiri.
  if ('status' in body) throw new HttpError(403, 'Status hanya dapat diubah oleh petugas');
  for (const key of Object.keys(body)) {
    if (!LAPORAN_FIELDS.includes(key)) throw bad(`Field tidak dikenal: ${key.slice(0, 30)}`);
  }

  const deskripsi = validateDeskripsi(body.deskripsi);

  if (!KELURAHAN.includes(body.kelurahan)) throw bad('Pilih kelurahan dari daftar');

  const { keparahan } = body;
  if (!Number.isInteger(keparahan) || keparahan < 1 || keparahan > 3) {
    throw bad('Keparahan harus 1–3');
  }

  const { latitude, longitude } = body;
  if (latitude === undefined || latitude === null || longitude === undefined || longitude === null) {
    throw bad('Pilih lokasi di peta');
  }
  const inBounds =
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= BOUNDS.latMin &&
    latitude <= BOUNDS.latMax &&
    longitude >= BOUNDS.lngMin &&
    longitude <= BOUNDS.lngMax;
  if (!inBounds) throw bad('Lokasi tidak valid');

  return { kelurahan: body.kelurahan, deskripsi, keparahan, latitude, longitude };
}

// Mengenali tipe berkas dari isinya (magic bytes), bukan dari ekstensi atau header klien.
export function sniffImage(buf) {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  return null;
}

// Tanggal "hari ini" menurut WIB (Asia/Jakarta), format YYYY-MM-DD.
export function hariWib(date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}
