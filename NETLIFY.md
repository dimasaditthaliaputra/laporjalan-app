# Deploy ke Netlify

Susunan di Netlify: **frontend** (`dist/`) dilayani CDN Netlify, **backend** berjalan sebagai Netlify Function
(`netlify/functions/api.mjs`, melayani seluruh `/api/*`), **data dan foto** di Supabase.
Semua logika backend tetap satu kode yang sama dengan mode lokal (`src/app.js`); fungsi hanya meneruskan request ke sana.

```
Browser ──▶ Netlify CDN (dist/)               halaman, JS, CSS
        └─▶ /api/* ──▶ Netlify Function ──▶ Supabase Postgres (data, sesi) + Storage (foto, bucket privat)
```

## 1. Persiapan Supabase (sekali, dari komputer Anda)
```bash
cd laporjalan
cp .env.example .env      # isi DATABASE_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
npm run db:setup          # skema (termasuk tabel sesi), bucket privat "foto"
ADMIN_PASSWORD='password-kuat-minimal-8' npm run db:setup -- --admin   # akun admin pertama
```
Skema **tidak** diterapkan otomatis oleh fungsi (supaya cold start cepat), jadi langkah ini wajib sebelum deploy dan setiap kali skema berubah.

## 2. Hubungkan repo ke Netlify
Repo GitHub berisi folder proyek ini di **root** (ada `package.json`, `netlify.toml`, `netlify/`). Pengaturan build diambil dari
`netlify.toml`, jadi layar "Set up" Netlify tidak perlu diubah (`npm run build` → `dist`).

## 3. Isi variabel lingkungan di Netlify
*Site configuration → Environment variables*. **Jangan** menaruh nilai-nilai ini di repo.

| Variabel | Nilai | Catatan |
|---|---|---|
| `DATABASE_URL` | connection string **Session pooler** Supabase | Rahasia (tandai *Contains secret values*). Karakter khusus di password harus di-URL-encode |
| `SUPABASE_URL` | `https://<ref>.supabase.co` | |
| `SUPABASE_SERVICE_ROLE_KEY` | kunci `service_role` | **Rahasia**, melewati RLS. Batasi *scope* ke **Functions** saja |
| `SUPABASE_BUCKET` | `foto` | Opsional (bawaan `foto`) |
| `DB_POOL_MAX` | `2` | Koneksi per instance fungsi; menjaga batas koneksi Supabase |
| `DATABASE_CA` | — | Opsional, sertifikat CA untuk verifikasi TLS penuh |
| `MAPTILER_KEY` | key MapTiler | Opsional (peta terang/gelap); batasi per domain di dashboard MapTiler |

Setelah menambah/mengubah variabel, jalankan **Deploy → Trigger deploy** agar fungsi memakai nilai terbaru.

## 4. Deploy dan uji
1. Klik **Start building**; tunggu hingga *Published*.
2. Buka `https://<nama-situs>.netlify.app` → landing page tampil.
3. Klik **Masuk** (`/masuk`), login dengan akun admin tadi, lalu buat akun warga/petugas lewat tab **Pengguna**.
4. Coba alur inti: lapor (dengan foto bukti), ubah status oleh petugas, lihat peta.

Jika bermasalah, lihat *Logs → Functions → api* di Netlify.

| Gejala | Penyebab umum |
|---|---|
| Login/peta gagal, respons "Server belum dikonfigurasi dengan benar" | Variabel lingkungan belum diisi atau salah nama (detail ada di log fungsi) |
| `password authentication failed` / `ENOTFOUND` di log | `DATABASE_URL` salah (lihat contoh bentuknya di `.env.example`) |
| Foto tidak muncul / gagal unggah | Bucket `foto` belum dibuat (`npm run db:setup`) atau `SUPABASE_SERVICE_ROLE_KEY` salah |
| Tabel/fungsi tidak ada | `npm run db:setup` belum dijalankan setelah skema berubah |
| `/masuk` menampilkan 404 | Pastikan `netlify.toml` ikut ter-commit (aturan redirect `/masuk`) |

## 5. Hal yang perlu diketahui
- **Sesi dan pembatas login disimpan di database** (tabel `sesi`, `batas_percobaan`), bukan memori, sehingga aman di serverless dan banyak instance. Hanya hash token yang disimpan.
- **Batas Netlify Functions:** waktu proses bawaan 10 detik, badan permintaan maksimal ±6 MB (foto kita maksimal 2 MB), dan *cold start* beberapa detik pada permintaan pertama.
- **Supabase gratis** dapat dijeda otomatis bila lama tidak dipakai; aktifkan lagi dari dashboard Supabase.
- **Jangan** menaruh `DATABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, atau password apa pun di kode frontend atau repo. Rotasi kunci bila sempat terpapar.
- Data pada aplikasi ini fiktif. Jangan memasukkan data pribadi sungguhan.

## 6. Untuk pengumpulan karya (workshop)
- **URL aplikasi:** `https://<nama-situs>.netlify.app`
- **Fitur utama:** pelaporan jalan rusak Kota Malang (peta, foto bukti, status, log, peran).
- **Hasil uji:** `npm test` (138 tes) dan alur inti di atas.
