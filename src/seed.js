// Data fiktif untuk demo. Semua akun, nama, dan laporan di sini rekaan.
import crypto from 'node:crypto';
import { hashPassword } from './db.js';
import { fotoSebelum, fotoSesudah } from './png.js';
import { hariWib } from './validate.js';

export const DEMO_USERS = [
  { id: 'u-warga-a', username: 'warga_a', nama: 'Warga A (Siti)', peran: 'warga', password: 'warga123' },
  { id: 'u-warga-b', username: 'warga_b', nama: 'Warga B (Budi)', peran: 'warga', password: 'warga123' },
  { id: 'u-petugas', username: 'petugas', nama: 'Petugas Dinas PU (Rina)', peran: 'petugas', password: 'petugas123' },
  { id: 'u-petugas-b', username: 'petugas_b', nama: 'Petugas Dinas PU (Agus)', peran: 'petugas', password: 'petugas123' },
  { id: 'u-admin', username: 'admin', nama: 'Admin Dinas PU (Dewi)', peran: 'admin', password: 'admin12345' },
];

const HARI = 24 * 3600 * 1000;

// Wilayah tugas petugas demo. Petugas tanpa wilayah tidak bisa mengerjakan laporan apa pun.
export const WILAYAH_DEMO = {
  'u-petugas': ['Klojen', 'Kauman', 'Oro-oro Dowo', 'Rampal Celaket', 'Sukoharjo', 'Dinoyo', 'Sumbersari', 'Blimbing'],
  'u-petugas-b': ['Sukun', 'Bandungrejosari', 'Kotalama', 'Sawojajar'],
};
const petugasUntuk = (kelurahan) => Object.entries(WILAYAH_DEMO).find(([, w]) => w.includes(kelurahan))?.[0] ?? 'u-petugas';

const LAPORAN = [
  // Titik berada di kelurahan terkait di Kota Malang (perkiraan); isi laporan dan pelapor tetap fiktif.
  { pelapor: 'u-warga-a', kel: 'Sukun', desk: 'Lubang dalam di tikungan, berbahaya untuk motor', kep: 3, lat: -7.9967, lng: 112.6125, hariLalu: 10, selesai: true },
  { pelapor: 'u-warga-b', kel: 'Sawojajar', desk: 'Aspal retak memanjang dan bergelombang di depan pasar', kep: 1, lat: -7.9755, lng: 112.6615, hariLalu: 5, diproses: true },
  { pelapor: 'u-warga-a', kel: 'Dinoyo', desk: 'Lubang besar depan SDN 2, genangan air saat hujan', kep: 2, lat: -7.9455, lng: 112.6105, hariLalu: 3, diproses: true },
  { pelapor: 'u-warga-b', kel: 'Kotalama', desk: 'Jalan amblas dekat selokan', kep: 3, lat: -8.001, lng: 112.6405, hariLalu: 2 },
  { pelapor: 'u-warga-a', kel: 'Klojen', desk: 'Beberapa lubang kecil sepanjang 20 meter', kep: 1, lat: -7.9815, lng: 112.631, hariLalu: 1, bukti: true },
];

export async function seed(db, files, now = new Date()) {
  for (const u of DEMO_USERS) {
    const { salt, hash } = hashPassword(u.password);
    await db.query(
      'INSERT INTO pengguna (id, username, nama, peran, pass_salt, pass_hash) VALUES ($1,$2,$3,$4,$5,$6)',
      [u.id, u.username, u.nama, u.peran, salt, hash],
    );
  }

  for (const [petugasId, daftar] of Object.entries(WILAYAH_DEMO)) {
    for (const k of daftar) await db.query('INSERT INTO petugas_wilayah (petugas_id, kelurahan) VALUES ($1,$2)', [petugasId, k]);
  }

  const log = (laporanId, waktu, aktor, jenis, dari, ke, catatan, fotoId = null) =>
    db.query(
      'INSERT INTO log_pengerjaan (laporan_id, waktu, aktor_id, jenis, status_dari, status_ke, catatan, foto_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
      [laporanId, waktu, aktor, jenis, dari, ke, catatan, fotoId],
    );

  const simpanFoto = async (laporanId, jenis, buf, waktu, userId, catatan) => {
    const file = `${crypto.randomBytes(16).toString('hex')}.png`;
    await files.put(file, buf, 'image/png');
    const { rows } = await db.query(
      'INSERT INTO foto (laporan_id, jenis, file, mime, diunggah_oleh, waktu, sha256) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id',
      [laporanId, jenis, file, 'image/png', userId, waktu, crypto.createHash('sha256').update(buf).digest('hex')],
    );
    await log(laporanId, waktu, userId, 'foto', null, null, catatan, rows[0].id);
  };

  for (const [i, l] of LAPORAN.entries()) {
    const dibuat = new Date(now.getTime() - l.hariLalu * HARI);
    const at = (jam) => new Date(dibuat.getTime() + jam * 3600 * 1000).toISOString();
    const status = l.selesai ? 'Selesai' : l.diproses ? 'Diproses' : 'Baru';
    const { rows } = await db.query(
      'INSERT INTO laporan (pelapor_id, kelurahan, deskripsi, keparahan, latitude, longitude, status, tanggal, hari) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',
      [l.pelapor, l.kel, l.desk, l.kep, l.lat, l.lng, status, dibuat.toISOString(), hariWib(dibuat)],
    );
    const id = rows[0].id;
    const petugas = petugasUntuk(l.kel);
    await log(id, at(0), l.pelapor, 'dibuat', null, 'Baru', 'Laporan dibuat');

    if (l.bukti) await simpanFoto(id, 'bukti', fotoSebelum(i), at(0.1), l.pelapor, 'Bukti foto ditambahkan');

    if (l.diproses || l.selesai) {
      await simpanFoto(id, 'sebelum', fotoSebelum(i), at(5), petugas, 'Foto sebelum diunggah');
      await log(id, at(6), petugas, 'status', 'Baru', 'Diproses', 'Tim survei sudah di lokasi, material dipesan');
    }
    if (l.selesai) {
      await log(id, at(30), petugas, 'catatan', null, null, 'Penambalan dan pemadatan aspal selesai dikerjakan');
      await simpanFoto(id, 'sesudah', fotoSesudah(i), at(31), petugas, 'Foto sesudah diunggah');
      await log(id, at(32), petugas, 'status', 'Diproses', 'Selesai', 'Jalan sudah bisa dilalui normal');
    }
  }
}
