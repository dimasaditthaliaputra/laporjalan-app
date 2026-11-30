// Adaptor Netlify Functions (v2: Request → Response) untuk server Node yang sama dengan mode lokal.
// Server HTTP dijalankan sekali per instance fungsi di localhost, lalu tiap request diteruskan ke sana.
// Dengan begitu seluruh logika (validasi, kebijakan akses, cookie, CSP) hanya ada di satu tempat: src/app.js.
import http from 'node:http';

// Header koneksi level-hop tidak boleh diteruskan; panjang/enkoding dihitung ulang oleh Response.
const HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'content-length', 'upgrade']);

const galat = (status, message) =>
  new Response(JSON.stringify({ error: message }), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export function buatHandler(buatApp) {
  let siap; // Promise<{ port }>, dipakai ulang selama instance hangat

  const mulai = () => {
    siap ??= (async () => {
      const app = await buatApp();
      await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
      return { port: app.server.address().port };
    })().catch((err) => {
      siap = undefined; // coba lagi pada request berikutnya
      throw err;
    });
    return siap;
  };

  return async function handler(req) {
    let port;
    try {
      ({ port } = await mulai());
    } catch (err) {
      console.error('Gagal memulai aplikasi:', err.message);
      // Pesan sengaja umum: detail (mis. nama variabel yang kurang) hanya di log fungsi, bukan ke pengunjung.
      return galat(500, 'Server belum dikonfigurasi dengan benar. Hubungi pengelola.');
    }

    const url = new URL(req.url);
    const body = req.method === 'GET' || req.method === 'HEAD' ? null : Buffer.from(await req.arrayBuffer());
    const headers = {};
    for (const [k, v] of req.headers) if (!HOP.has(k)) headers[k] = v;
    headers.host = url.host; // pemeriksaan CSRF membandingkan header Origin dengan Host
    if (body) headers['content-length'] = String(body.length);

    return new Promise((resolve) => {
      const out = http.request({ host: '127.0.0.1', port, method: req.method, path: url.pathname + url.search, headers }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const h = new Headers();
          for (const [k, v] of Object.entries(res.headers)) {
            if (HOP.has(k) || v === undefined) continue;
            if (Array.isArray(v)) v.forEach((x) => h.append(k, x)); // mis. beberapa Set-Cookie
            else h.set(k, String(v));
          }
          const tanpaBody = res.statusCode === 204 || res.statusCode === 304 || req.method === 'HEAD';
          resolve(new Response(tanpaBody ? null : Buffer.concat(chunks), { status: res.statusCode, headers: h }));
        });
      });
      out.on('error', (err) => {
        console.error('Teruskan request gagal:', err.message);
        resolve(galat(502, 'Server tidak dapat memproses permintaan.'));
      });
      if (body) out.write(body);
      out.end();
    });
  };
}
