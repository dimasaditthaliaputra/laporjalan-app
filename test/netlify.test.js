// Menguji adaptor Netlify Function (Request → server Node → Response) tanpa Netlify:
// cookie, CSRF, biner (foto), IP klien dari header Netlify, dan penanganan galat konfigurasi.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { buatHandler } from '../netlify/lib/handler.mjs';
import { fotoSebelum } from '../src/png.js';

const SITE = 'https://laporjalan-uji.netlify.app';
let app;
let tmp;
let handler;

before(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'laporjalan-nf-'));
  handler = buatHandler(async () => {
    app = await createApp({ uploadDir: path.join(tmp, 'uploads'), withSeed: true, trustProxy: true, secureCookies: true });
    return app;
  });
});

after(async () => {
  await app?.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

function panggil(p, { method = 'GET', body, headers = {}, cookie, ip, origin = method === 'GET' ? undefined : SITE, csrf = true } = {}) {
  const h = { ...(csrf ? { 'X-Requested-With': 'laporjalan' } : {}), ...headers };
  if (origin) h.Origin = origin;
  if (cookie) h.Cookie = cookie;
  if (ip) h['x-nf-client-connection-ip'] = ip;
  let payload;
  if (body !== undefined) {
    if (typeof body === 'object' && !(body instanceof Uint8Array)) { h['Content-Type'] = 'application/json'; payload = JSON.stringify(body); } else payload = body;
  }
  return handler(new Request(SITE + p, { method, headers: h, body: payload }));
}

async function login(username, password, ip) {
  const res = await panggil('/api/login', { method: 'POST', body: { username, password }, ip });
  const sc = res.headers.getSetCookie?.()[0] ?? res.headers.get('set-cookie') ?? '';
  return { res, cookie: sc.split(';')[0], setCookie: sc };
}

test('netlify: /api/config lewat adaptor mengembalikan JSON dan header keamanan', async () => {
  const res = await panggil('/api/config');
  assert.equal(res.status, 200);
  const cfg = await res.json();
  assert.ok(Array.isArray(cfg.kelurahan) && cfg.kelurahan.length === 12);
  assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
});

test('netlify: login mengeluarkan cookie HttpOnly + Secure + SameSite=Strict dan sesi berlaku di request berikutnya', async () => {
  const { res, cookie, setCookie } = await login('warga_a', 'warga123');
  assert.equal(res.status, 200);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /Secure/);
  assert.match(setCookie, /SameSite=Strict/);
  const me = await panggil('/api/me', { cookie });
  assert.equal(me.status, 200);
  assert.equal((await me.json()).peran, 'warga');
  assert.equal((await panggil('/api/me')).status, 401, 'tanpa cookie ditolak');
});

test('netlify: perlindungan CSRF tetap berlaku (Origin asing, tanpa header kustom)', async () => {
  const salahOrigin = await panggil('/api/login', { method: 'POST', body: { username: 'warga_a', password: 'warga123' }, origin: 'https://jahat.example' });
  assert.equal(salahOrigin.status, 403);
  const tanpaHeader = await panggil('/api/login', { method: 'POST', body: { username: 'warga_a', password: 'warga123' }, csrf: false });
  assert.equal(tanpaHeader.status, 403);
});

test('netlify: data biner utuh — unduh foto (ETag/304) dan unggah foto lewat adaptor', async () => {
  const { cookie: warga } = await login('warga_a', 'warga123');
  const foto = await panggil('/api/foto/1', { cookie: warga });
  assert.equal(foto.status, 200);
  assert.equal(foto.headers.get('content-type'), 'image/png');
  const bytes = Buffer.from(await foto.arrayBuffer());
  assert.deepEqual([...bytes.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const etag = foto.headers.get('etag');
  const lagi = await panggil('/api/foto/1', { cookie: warga, headers: { 'If-None-Match': etag } });
  assert.equal(lagi.status, 304);
  assert.equal((await lagi.arrayBuffer()).byteLength, 0);

  // petugas (wilayah Klojen) mengunggah foto sebelum ke laporan #5 (Klojen) dengan badan biner
  const { cookie: petugas } = await login('petugas', 'petugas123');
  const png = fotoSebelum();
  const up = await panggil('/api/laporan/5/foto?jenis=sebelum', { method: 'POST', body: new Uint8Array(png), headers: { 'Content-Type': 'image/png' }, cookie: petugas });
  assert.equal(up.status, 201);
  const detail = await up.json();
  const baru = detail.foto.filter((f) => f.jenis === 'sebelum').at(-1);
  const kembali = Buffer.from(await (await panggil(`/api/foto/${baru.id}`, { cookie: petugas })).arrayBuffer());
  assert.ok(kembali.equals(png), 'isi yang disimpan identik dengan yang diunggah (foto tanpa metadata)');
});

test('netlify: pembatas login memakai IP klien dari header Netlify (bukan IP localhost adaptor)', async () => {
  let terakhir;
  for (let i = 0; i < 6; i++) terakhir = await login('warga_b', 'salah-terus', '203.0.113.10');
  assert.equal(terakhir.res.status, 429, 'IP pertama terkunci');
  const lain = await login('warga_b', 'salah-terus', '203.0.113.99');
  assert.equal(lain.res.status, 401, 'IP lain tidak ikut terkunci');
  const sah = await login('warga_b', 'warga123', '203.0.113.99');
  assert.equal(sah.res.status, 200);
});

test('netlify: rute tidak dikenal dijawab JSON yang rapi; tanpa login ditolak 401', async () => {
  assert.equal((await panggil('/api/tidak-ada')).status, 401);
  const { cookie } = await login('warga_a', 'warga123');
  const r = await panggil('/api/tidak-ada', { cookie });
  assert.equal(r.status, 404);
  assert.match((await r.json()).error, /tidak ditemukan/i);
});

test('netlify: konfigurasi gagal → 500 umum tanpa membocorkan detail; request berikutnya mencoba lagi', async () => {
  let percobaan = 0;
  const log = [];
  const asli = console.error;
  console.error = (...a) => log.push(a.join(' '));
  let sementara;
  try {
    const h = buatHandler(async () => {
      percobaan++;
      if (percobaan === 1) throw new Error('DATABASE_URL belum diisi (rahasia=postgres://user:sandi-rahasia@host)');
      sementara = await createApp({ uploadDir: path.join(tmp, 'u-lain'), withSeed: false });
      return sementara;
    });
    const gagal = await h(new Request(SITE + '/api/config'));
    assert.equal(gagal.status, 500);
    const teks = await gagal.text();
    assert.ok(!teks.includes('sandi-rahasia') && !teks.includes('DATABASE_URL'), 'detail tidak boleh sampai ke pengunjung');
    assert.ok(log.some((l) => l.includes('DATABASE_URL')), 'detail tetap tercatat di log fungsi');
    const ok = await h(new Request(SITE + '/api/config'));
    assert.equal(ok.status, 200, 'pulih pada percobaan berikutnya');
  } finally {
    console.error = asli;
    await sementara?.close();
  }
});
