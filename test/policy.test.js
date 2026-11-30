// Tes unit kebijakan akses: matriks peran × aksi × kondisi sumber daya, tanpa server/database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AKSI, IZIN, KONDISI, PERAN, can, keputusan, authorize } from '../src/policy.js';

const user = (peran, id = `u-${peran}`) => ({ id, peran });
const warga = user('warga', 'u-a');
const wargaLain = user('warga', 'u-b');
const petugas = { ...user('petugas'), wilayah: ['Klojen', 'Kauman'] };
const petugasLain = { ...user('petugas', 'u-petugas-b'), wilayah: ['Sukun'] };
const petugasKosong = { ...user('petugas', 'u-petugas-c'), wilayah: [] };
const admin = user('admin');
const lap = (status, pelapor_id = 'u-a', kelurahan = 'Klojen') => ({ status, pelapor_id, kelurahan });

// [peran, aksi, resource, diizinkan?, status penolakan]
const MATRIKS = [
  // --- melihat ---
  [warga, 'laporan:lihat', lap('Baru'), true],
  [petugas, 'laporan:lihat', lap('Baru'), true],
  [admin, 'laporan:lihat', lap('Baru'), true],
  [warga, 'pelapor:lihat', lap('Baru'), false, 403],
  [petugas, 'pelapor:lihat', lap('Baru'), true],
  [petugasLain, 'pelapor:lihat', lap('Baru'), false, 403],
  [admin, 'pelapor:lihat', lap('Baru'), true],
  [admin, 'pelapor:lihat', lap('Baru', 'u-a', 'Sukun'), true],
  [warga, 'foto:lihat', lap('Baru'), true],
  [admin, 'foto:lihat', lap('Baru'), true],
  // --- membuat/mengedit laporan ---
  [warga, 'laporan:buat', undefined, true],
  [petugas, 'laporan:buat', undefined, false, 403],
  [admin, 'laporan:buat', undefined, false, 403],
  [warga, 'laporan:edit', lap('Baru'), true],
  [warga, 'laporan:edit', lap('Diproses'), false, 403],
  [warga, 'laporan:edit', lap('Selesai'), false, 403],
  [wargaLain, 'laporan:edit', lap('Baru'), false, 403],
  [petugas, 'laporan:edit', lap('Baru'), false, 403],
  [admin, 'laporan:edit', lap('Baru'), false, 403],
  // --- operasional petugas ---
  [petugas, 'laporan:status', lap('Baru'), true],
  [warga, 'laporan:status', lap('Baru'), false, 403],
  [admin, 'laporan:status', lap('Baru'), false, 403],
  [petugas, 'laporan:catatan', lap('Baru'), true],
  [warga, 'laporan:catatan', lap('Baru'), false, 403],
  [admin, 'laporan:catatan', lap('Baru'), false, 403],
  // --- foto bukti (warga pemilik) ---
  [warga, 'foto:bukti:unggah', lap('Baru'), true],
  [warga, 'foto:bukti:unggah', lap('Diproses'), false, 403],
  [wargaLain, 'foto:bukti:unggah', lap('Baru'), false, 403],
  [petugas, 'foto:bukti:unggah', lap('Baru'), false, 403],
  [admin, 'foto:bukti:unggah', lap('Baru'), false, 403],
  [warga, 'foto:bukti:lihat', lap('Selesai'), true],
  [wargaLain, 'foto:bukti:lihat', lap('Baru'), false, 403],
  [petugas, 'foto:bukti:lihat', lap('Baru'), true],
  [admin, 'foto:bukti:lihat', lap('Baru'), false, 403], // bukti memuat data pribadi: admin tidak perlu
  // --- foto sebelum/sesudah (petugas) ---
  [petugas, 'foto:sebelum:unggah', lap('Baru'), true],
  [warga, 'foto:sebelum:unggah', lap('Baru'), false, 403],
  [admin, 'foto:sebelum:unggah', lap('Baru'), false, 403],
  [petugas, 'foto:sesudah:unggah', lap('Baru'), false, 400],
  [petugas, 'foto:sesudah:unggah', lap('Diproses'), true],
  [petugas, 'foto:sesudah:unggah', lap('Selesai'), true],
  [warga, 'foto:sesudah:unggah', lap('Diproses'), false, 403],
  [admin, 'foto:sesudah:unggah', lap('Diproses'), false, 403],
  // --- administrasi ---
  [admin, 'pengguna:kelola', undefined, true],
  [warga, 'pengguna:kelola', undefined, false, 403],
  [petugas, 'pengguna:kelola', undefined, false, 403],
  [admin, 'audit:lihat', undefined, true],
  // --- wilayah tugas petugas: di luar wilayah (atau tanpa wilayah) ditolak untuk semua aksi operasional ---
  [petugasLain, 'laporan:status', lap('Baru'), false, 403],
  [petugasKosong, 'laporan:status', lap('Baru'), false, 403],
  [petugasLain, 'laporan:catatan', lap('Baru'), false, 403],
  [petugasKosong, 'laporan:catatan', lap('Baru'), false, 403],
  [petugasLain, 'foto:sebelum:unggah', lap('Baru'), false, 403],
  [petugasKosong, 'foto:sebelum:unggah', lap('Baru'), false, 403],
  [petugasLain, 'foto:sesudah:unggah', lap('Diproses'), false, 403],
  [petugasLain, 'foto:bukti:lihat', lap('Baru'), false, 403],
  [petugasKosong, 'foto:bukti:lihat', lap('Baru'), false, 403],
  [petugasKosong, 'pelapor:lihat', lap('Baru'), false, 403],
  [{ ...petugas, wilayah: undefined }, 'laporan:status', lap('Baru'), false, 403],
  [petugas, 'laporan:status', lap('Baru', 'u-a', 'Kauman'), true],
  [petugas, 'laporan:status', lap('Baru', 'u-a', 'Sukun'), false, 403],
  [petugas, 'laporan:status', { status: 'Baru' }, false, 403],
  // --- administrasi akun lanjutan ---
  ...['pengguna:aktif', 'pengguna:hapus', 'pengguna:reset-password', 'pengguna:wilayah'].flatMap((aksi) => [
    [admin, aksi, undefined, true],
    [warga, aksi, undefined, false, 403],
    [petugas, aksi, undefined, false, 403],
  ]),
  // --- ganti password sendiri: semua peran ---
  [warga, 'akun:ganti-password', undefined, true],
  [petugas, 'akun:ganti-password', undefined, true],
  [admin, 'akun:ganti-password', undefined, true],
  [petugas, 'foto:lihat', lap('Baru'), true],
  [warga, 'audit:lihat', undefined, false, 403],
  [petugas, 'audit:lihat', undefined, false, 403],
];

for (const [u, aksi, resource, ok, status] of MATRIKS) {
  const sampel = resource ? `${resource.status}${resource.pelapor_id === u.id ? ' (milik sendiri)' : ''}` : '-';
  test(`kebijakan: ${u.peran}${u.id === 'u-b' ? ' lain' : u.id === 'u-petugas-b' ? ' (wilayah lain)' : u.id === 'u-petugas-c' ? ' (tanpa wilayah)' : ''} → ${aksi} [${sampel}${resource?.kelurahan ? ' @' + resource.kelurahan : ''}] = ${ok ? 'izin' : `tolak ${status}`}`, () => {
    const k = keputusan(u, aksi, resource);
    assert.equal(k.allow, ok);
    if (!ok) {
      assert.equal(k.status, status);
      assert.ok(k.message);
      assert.throws(() => authorize(u, aksi, resource), (e) => e.status === status);
    } else {
      assert.doesNotThrow(() => authorize(u, aksi, resource));
    }
  });
}

test('kebijakan: matriks lengkap — setiap aksi diuji untuk setiap peran', () => {
  const diuji = new Set(MATRIKS.map(([u, aksi]) => `${u.peran}|${aksi}`));
  const kurang = [];
  for (const p of PERAN) for (const aksi of AKSI) if (!diuji.has(`${p}|${aksi}`)) kurang.push(`${p} × ${aksi}`);
  assert.deepEqual(kurang, [], 'pasangan peran × aksi yang belum diuji eksplisit');
});

test('kebijakan: admin tidak punya izin operasional (hak minimum)', () => {
  for (const aksi of ['laporan:buat', 'laporan:edit', 'laporan:status', 'laporan:catatan', 'foto:bukti:unggah', 'foto:bukti:lihat', 'foto:sebelum:unggah', 'foto:sesudah:unggah']) {
    assert.ok(!IZIN.admin.includes(aksi), `admin tidak boleh punya ${aksi}`);
  }
  for (const aksi of ['pengguna:kelola', 'audit:lihat']) {
    assert.ok(!IZIN.warga.includes(aksi) && !IZIN.petugas.includes(aksi), `${aksi} khusus admin`);
  }
});

test('kebijakan: pengguna tidak dikenal, tanpa peran, atau peran palsu selalu ditolak', () => {
  for (const u of [null, undefined, {}, { id: 'x' }, { id: 'x', peran: 'superuser' }, { id: 'x', peran: 'ADMIN' }, { id: 'x', peran: '__proto__' }]) {
    for (const aksi of AKSI) assert.equal(can(u, aksi, lap('Baru')), false, `${JSON.stringify(u)} → ${aksi}`);
  }
  assert.equal(can(admin, 'aksi:tidak-ada'), false);
  assert.equal(can(admin, 'constructor'), false);
});

test('kebijakan: setiap aturan kondisi merujuk ke aksi yang ada', () => {
  for (const aksi of Object.keys(KONDISI)) assert.ok(AKSI.includes(aksi), aksi);
});

test('kebijakan: app.js hanya memakai aksi yang terdaftar dan tidak membandingkan peran langsung', () => {
  const src = fs.readFileSync(fileURLToPath(new URL('../src/app.js', import.meta.url)), 'utf8');
  // Semua literal aksi di app.js (authorize/can langsung, maupun lewat ekspresi seperti ternary).
  const dipakai = [...src.matchAll(/'((?:laporan|foto|pelapor|pengguna|audit|akun):[a-z:-]+)'/g)].map((m) => m[1]);
  assert.ok(dipakai.length >= 10, 'harus ada banyak pemakaian kebijakan');
  for (const aksi of dipakai) assert.ok(AKSI.includes(aksi), `aksi tidak terdaftar: ${aksi}`);
  // aksi dinamis foto:${jenis}:unggah harus ada untuk ketiga jenis
  for (const j of ['bukti', 'sebelum', 'sesudah']) assert.ok(AKSI.includes(`foto:${j}:unggah`));
  // semua aksi di kebijakan dipakai di suatu tempat (tidak ada izin yatim)
  const semuaDipakai = new Set(dipakai);
  for (const j of ['bukti', 'sebelum', 'sesudah']) semuaDipakai.add(`foto:${j}:unggah`);
  for (const aksi of AKSI) assert.ok(semuaDipakai.has(aksi), `aksi tidak pernah dipakai handler: ${aksi}`);
  // tidak boleh ada perbandingan peran langsung (selain menerbitkan peran saat login)
  const langsung = src.split('\n').filter((l) => /\.peran\s*[!=]==?\s*['"]/.test(l) || /requirePeran/.test(l));
  assert.deepEqual(langsung, [], `pemeriksaan peran langsung ditemukan:\n${langsung.join('\n')}`);
});
