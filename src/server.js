import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = process.env.DATA_DIR ?? path.join(root, 'data');
const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '127.0.0.1';

const databaseUrl = process.env.DATABASE_URL || '';
const supabase = {
  url: process.env.SUPABASE_URL || '',
  serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  bucket: process.env.SUPABASE_BUCKET || 'foto',
};
const useSupabaseStorage = Boolean(supabase.url && supabase.serviceKey);

if (process.argv.includes('--reset')) {
  fs.rmSync(dataDir, { recursive: true, force: true });
  console.log(`Data lokal dihapus (${dataDir}).${databaseUrl ? ' Database Supabase TIDAK disentuh.' : ' Akan dibuat ulang dengan data fiktif.'}`);
}

const { server } = await createApp({
  databaseUrl: databaseUrl || undefined,
  databaseCa: process.env.DATABASE_CA || undefined,
  dataDir: databaseUrl ? undefined : path.join(dataDir, 'pglite'),
  uploadDir: path.join(dataDir, 'uploads'),
  supabase: useSupabaseStorage ? supabase : undefined,
  secureCookies: process.env.NODE_ENV === 'production',
  // Akun demo hanya dibuat otomatis untuk database lokal. Untuk Supabase pakai `npm run db:setup -- --seed`.
  withSeed: !databaseUrl,
  mapTilerKey: process.env.MAPTILER_KEY ?? '',
});

server.listen(port, host, () => {
  console.log(`LaporJalan berjalan di http://${host}:${port}`);
  console.log(`Database: ${databaseUrl ? 'Supabase Postgres' : 'Postgres lokal tertanam (PGlite)'}`);
  console.log(`Foto    : ${useSupabaseStorage ? `Supabase Storage (bucket "${supabase.bucket}")` : 'disk lokal'}`);
  if (databaseUrl && !useSupabaseStorage) {
    console.warn('PERINGATAN: DATABASE_URL diisi tetapi SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY belum; foto disimpan di disk lokal dan hilang di hosting tanpa disk tetap.');
  }
  console.log(process.env.MAPTILER_KEY ? 'Peta    : MapTiler' : 'Peta    : OpenStreetMap (isi MAPTILER_KEY di .env untuk MapTiler)');
  if (!databaseUrl) console.log('Akun demo (fiktif): warga_a / warga123, warga_b / warga123, petugas / petugas123');
});
