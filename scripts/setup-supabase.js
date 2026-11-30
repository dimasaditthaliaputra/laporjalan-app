// Menyiapkan project Supabase: skema, bucket foto privat, dan (opsional) data demo.
//   npm run db:setup              → skema + bucket
//   npm run db:setup -- --seed    → plus akun/laporan demo (HANYA untuk project percobaan)
//   ADMIN_PASSWORD=... npm run db:setup -- --admin   → buat akun admin pertama bila belum ada admin
//                                  (ADMIN_USERNAME opsional, bawaan "admin"; password 8–72 karakter)
import crypto from 'node:crypto';
import { openDb, ensureSchema, hashPassword } from '../src/db.js';
import { createStore } from '../src/store.js';
import { supabaseClient, supabaseFiles } from '../src/files.js';
import { seed } from '../src/seed.js';
import { MAX_FOTO_BYTES } from '../src/validate.js';

const need = (name) => {
  const v = process.env[name];
  if (!v) {
    console.error(`Variabel ${name} belum diisi. Salin .env.example ke .env dan lengkapi.`);
    process.exit(1);
  }
  return v;
};

const databaseUrl = need('DATABASE_URL');
const url = need('SUPABASE_URL');
const serviceKey = need('SUPABASE_SERVICE_ROLE_KEY');
const bucket = process.env.SUPABASE_BUCKET || 'foto';

const db = await openDb({ url: databaseUrl, caFile: process.env.DATABASE_CA || undefined });
try {
  await ensureSchema(db);
  console.log('✓ Skema diterapkan (tabel, fungsi, trigger log, RLS)');

  // Gangguan jaringan sesaat ("fetch failed") bisa terjadi walau permintaan sudah diproses server,
  // jadi: coba lagi, dan sebelum menyerah periksa apakah bucket sudah ada.
  const storage = supabaseClient({ url, serviceKey }).storage;
  let hasil = '';
  for (let percobaan = 1; !hasil; percobaan++) {
    const { error } = await storage.createBucket(bucket, {
      public: false,
      fileSizeLimit: MAX_FOTO_BYTES,
      allowedMimeTypes: ['image/png', 'image/jpeg'],
    });
    if (!error) hasil = 'dibuat';
    else if (/already exists|duplicate/i.test(error.message)) hasil = 'sudah ada';
    else if ((await storage.getBucket(bucket)).data) hasil = 'sudah ada';
    else if (percobaan >= 3) throw new Error(`Bucket: ${error.message}. Periksa koneksi internet/VPN dan nilai SUPABASE_URL.`);
    else await new Promise((r) => setTimeout(r, 1500 * percobaan));
  }
  console.log(`✓ Bucket privat "${bucket}" ${hasil}`);

  if (process.argv.includes('--admin')) {
    const username = process.env.ADMIN_USERNAME || 'admin';
    const password = process.env.ADMIN_PASSWORD || '';
    if (!/^[a-z0-9_]{3,32}$/.test(username)) throw new Error('ADMIN_USERNAME: 3–32 karakter huruf kecil, angka, atau _');
    if (password.length < 8 || password.length > 72) throw new Error('Isi ADMIN_PASSWORD (8–72 karakter) di environment saat menjalankan perintah ini.');
    const { rows } = await db.query("SELECT count(*)::int AS n FROM pengguna WHERE peran = 'admin'");
    if (rows[0].n > 0) {
      console.log('• Admin dilewati: sudah ada akun admin.');
    } else {
      const { salt, hash } = hashPassword(password);
      await db.query(
        "INSERT INTO pengguna (id, username, nama, peran, pass_salt, pass_hash) VALUES ($1,$2,'Administrator','admin',$3,$4)",
        [`u-${crypto.randomBytes(8).toString('hex')}`, username, salt, hash],
      );
      console.log(`✓ Akun admin "${username}" dibuat. Segera login dan simpan passwordnya dengan aman.`);
    }
  }

  if (process.argv.includes('--seed')) {
    const store = createStore(db);
    if ((await store.countUsers()) > 0) {
      console.log('• Seed dilewati: tabel pengguna sudah berisi data.');
    } else {
      await seed(db, supabaseFiles({ url, serviceKey, bucket }));
      console.log('✓ Data demo dibuat. Akun: warga_a / warga123, warga_b / warga123, petugas / petugas123');
      console.log('  Password ini publik di repo; jangan dipakai di project dengan data asli.');
    }
  }
} finally {
  await db.close();
}
