// Adapter Postgres tunggal: Supabase (driver pg) bila DATABASE_URL diisi, selain itu PGlite
// (Postgres sungguhan di dalam proses Node) agar lokal/tes tidak butuh akun maupun instalasi apa pun.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const SCHEMA_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'supabase', 'schema.sql');

// pg mengembalikan int8 (count) sebagai string; semua kolom kita int4/float8/timestamptz sehingga aman.
export async function openDb({ url, dataDir, caFile } = {}) {
  if (url) {
    // Host jarak jauh (Supabase) wajib TLS. Isi DATABASE_CA dengan sertifikat CA Supabase agar sertifikat
    // diverifikasi penuh; tanpa itu koneksi tetap terenkripsi tetapi sertifikat tidak diverifikasi.
    // Postgres di mesin sendiri (localhost) umumnya tanpa TLS.
    let host;
    try {
      const parsed = new URL(url);
      if (!/^postgres(ql)?:$/.test(parsed.protocol)) throw new Error('protokol');
      host = parsed.hostname;
    } catch {
      // Sengaja tidak mencetak nilainya: DATABASE_URL memuat password.
      throw new Error(
        'DATABASE_URL bukan connection string yang valid. Isi dengan string lengkap dari Supabase (Connect → Session pooler), ' +
          'contoh: postgresql://postgres.<ref>:<PASSWORD>@aws-0-<region>.pooler.supabase.com:5432/postgres ' +
          '(karakter khusus di password harus di-URL-encode, mis. @ → %40).',
      );
    }
    const lokal = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host);
    const ssl = lokal ? false : caFile ? { ca: fs.readFileSync(caFile, 'utf8') } : { rejectUnauthorized: false };
    // Serverless: tiap instance cukup 1–2 koneksi (atur DB_POOL_MAX); gunakan Session/Transaction pooler Supabase.
    const pool = new pg.Pool({ connectionString: url, ssl, max: Number(process.env.DB_POOL_MAX) || 5 });
    pool.on('error', (err) => console.error('pg pool:', err.message));
    return {
      kind: 'postgres',
      query: (sql, params) => pool.query(sql, params),
      exec: (sql) => pool.query(sql),
      close: () => pool.end(),
    };
  }
  if (dataDir) fs.mkdirSync(dataDir, { recursive: true }); // PGlite tidak membuat folder induk sendiri
  // Dimuat dinamis: hanya untuk mode lokal/tes, tidak diikutkan ke bundel fungsi serverless.
  const { PGlite } = await import('@electric-sql/pglite');
  const db = dataDir ? await PGlite.create(dataDir) : await PGlite.create();
  return {
    kind: 'pglite',
    query: (sql, params) => db.query(sql, params),
    exec: (sql) => db.exec(sql),
    close: () => db.close(),
  };
}

export const ensureSchema = (db) => db.exec(fs.readFileSync(SCHEMA_FILE, 'utf8'));

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 32).toString('hex');
  return { salt, hash };
}

export function verifyPassword(password, salt, expectedHex) {
  const actual = crypto.scryptSync(password, salt, 32);
  const expected = Buffer.from(expectedHex, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}
