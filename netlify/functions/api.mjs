// Netlify Function untuk seluruh /api/*. Konfigurasi dari variabel lingkungan Netlify (jangan di repo).
import { createApp } from '../../src/app.js';
import { buatHandler } from '../lib/handler.mjs';

const butuh = (nama) => {
  const v = process.env[nama];
  if (!v) throw new Error(`Variabel lingkungan ${nama} belum diisi di Netlify`);
  return v;
};

export default buatHandler(() =>
  createApp({
    databaseUrl: butuh('DATABASE_URL'),
    databaseCa: process.env.DATABASE_CA || undefined,
    // Foto wajib di Supabase Storage: fungsi serverless tidak punya disk tetap.
    supabase: { url: butuh('SUPABASE_URL'), serviceKey: butuh('SUPABASE_SERVICE_ROLE_KEY'), bucket: process.env.SUPABASE_BUCKET || 'foto' },
    mapTilerKey: process.env.MAPTILER_KEY ?? '',
    secureCookies: true,
    autoMigrate: false, // skema diterapkan sekali lewat \`npm run db:setup\`, bukan di tiap cold start
    trustProxy: true, // IP klien dari header x-nf-client-connection-ip milik Netlify
    withSeed: false,
  }),
);

// Rute langsung ke /api/* (tanpa redirect, sehingga path asli tetap utuh).
export const config = { path: '/api/*' };
