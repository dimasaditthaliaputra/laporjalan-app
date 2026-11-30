// Penyimpanan berkas foto: disk lokal (dev/tes) atau Supabase Storage (bucket privat).
// Berkas tidak pernah punya URL publik; server membacanya dan mengirimkannya setelah memeriksa izin.
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

export function localFiles(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const target = (name) => path.join(dir, path.basename(name));
  return {
    kind: 'disk',
    async put(name, buf) { fs.writeFileSync(target(name), buf, { flag: 'wx' }); },
    async get(name) { return fs.readFileSync(target(name)); },
    async remove(name) { fs.rmSync(target(name), { force: true }); },
  };
}

export function supabaseClient({ url, serviceKey }) {
  // service role key melewati RLS/policy Storage: simpan hanya di server, jangan pernah kirim ke browser.
  return createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function supabaseFiles({ url, serviceKey, bucket = 'foto' }) {
  const store = supabaseClient({ url, serviceKey }).storage.from(bucket);
  return {
    kind: 'supabase-storage',
    async put(name, buf, mime) {
      const { error } = await store.upload(name, buf, { contentType: mime, upsert: false });
      if (error) throw new Error(`Storage: ${error.message}`);
    },
    async get(name) {
      const { data, error } = await store.download(name);
      if (error) throw new Error(`Storage: ${error.message}`);
      return Buffer.from(await data.arrayBuffer());
    },
    async remove(name) {
      await store.remove([name]);
    },
  };
}
