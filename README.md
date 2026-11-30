# LaporJalan (prototipe)

Pelaporan jalan rusak warga **Kota Malang**: peta, status progres, foto bukti dari warga, foto sebelum/sesudah dari petugas, dan log pengerjaan.
Dibuat dari [PRD.md](../PRD.md). **Semua data fiktif.**

**Stack:** React 19 + TypeScript + **shadcn/ui** (Tailwind CSS 4, Radix) + react-leaflet (Vite) · Node.js (tanpa framework) · **Supabase** (Postgres + Storage).

```
Browser (React)  ──fetch JSON──▶  Server Node (src/app.js)  ──▶  Postgres  (Supabase, atau PGlite lokal)
 react-leaflet, form              validasi + hak akses            pengguna, laporan, foto, log_pengerjaan
                                  (satu-satunya penjaga)    ──▶  Storage   (bucket privat "foto", atau disk lokal)
```

Browser **tidak pernah** bicara langsung ke Supabase. Kredensial Supabase hanya ada di `.env` server.

## Menjalankan

Syarat: Node.js 22.5+ (dicoba di Node 26).

### A. Lokal, tanpa akun apa pun (default)
```bash
cd laporjalan
npm install
npm run build        # type-check + build React ke dist/
npm start            # http://127.0.0.1:3000
```
Memakai Postgres tertanam (PGlite) dengan skema yang sama persis dengan Supabase, dan foto di `data/uploads/`. Data demo dibuat otomatis. `npm run reset` menghapus data lokal.

> Data lama dari versi SQLite (`data/laporjalan.db*`) tidak dipakai lagi. Jalankan `npm run reset` sekali.

> **Sudah pernah menjalankan `db:setup` sebelumnya?** Jalankan lagi `npm run db:setup`. Skema bersifat idempotent dan akan menambahkan kolom `sha256`, peran `admin`, tabel `audit_log`, serta memperbarui fungsi database (versi lama dihapus otomatis).
>
> **Belum punya akun admin di project Supabase?** Jalankan sekali (ganti password):
> ```bash
> ADMIN_PASSWORD='password-kuat-minimal-8' npm run db:setup -- --admin
> ```
> Akun `admin` dibuat hanya jika belum ada admin. Setelah login, admin bisa membuat akun lain dan mengubah peran lewat tab **Pengguna**.

### B. Dengan Supabase
Project: https://supabase.com/dashboard/project/sbehqndmzotqlazlwtsw

1. `cp .env.example .env`, lalu isi:
   - `DATABASE_URL` — *Project Settings → Database → Connection string → Session pooler* (ganti `[YOUR-PASSWORD]`).
   - `SUPABASE_SERVICE_ROLE_KEY` — *Project Settings → API → service_role*. **Rahasia**: melewati RLS. Hanya untuk server.
   - (opsional) `DATABASE_CA` — sertifikat CA dari *Database → SSL Configuration* agar TLS diverifikasi penuh.
2. Siapkan project (skema + bucket privat):
   ```bash
   npm run db:setup              # terapkan skema, buat bucket "foto"
   npm run db:setup -- --seed    # plus akun & laporan demo (hanya untuk project percobaan!)
   ```
   Skema ada di [supabase/schema.sql](supabase/schema.sql); bisa juga ditempel manual di *SQL Editor*.
3. `npm run build && npm start` — terminal menampilkan `Database: Supabase Postgres` dan `Foto: Supabase Storage`.

> Akun demo (`warga123`/`petugas123`) tercantum di repo ini. Jangan dibuat di project berisi data asli.

### Mode pengembangan (hot reload)
```bash
npm start            # API di :3000
npm run dev          # Vite di http://localhost:5173, /api diteruskan ke :3000
npm run typecheck    # cek tipe TypeScript
```

### Peta dan API key
Sumber tile ditentukan server: tanpa key memakai OpenStreetMap; isi `MAPTILER_KEY` untuk [MapTiler](https://cloud.maptiler.com/account/keys/) (terang/gelap otomatis).
- Key tile selalu terlihat di browser. Batasi dengan *Allowed HTTP origins* di dashboard MapTiler.
- OpenStreetMap menolak browser tanpa header Referer (gambar "Access blocked / 403"), mis. akibat Brave Shields. Jika terjadi, pakai MapTiler.

### Akun demo (fiktif)

| Username | Password | Peran |
|---|---|---|
| `warga_a` | `warga123` | Warga |
| `warga_b` | `warga123` | Warga |
| `petugas` | `petugas123` | Petugas Dinas PU |
| `admin` | `admin12345` | Admin (kelola akun & peran, hanya baca laporan) |

## Menguji

### 1. Tes otomatis
```bash
npm test                     # 90 tes, memakai Postgres tertanam (PGlite)
npm run typecheck
```
Mencakup kriteria PRD bagian 7: skenario berhasil dan semua skenario ❌, hak akses, privasi pelapor, **foto bukti** (maks 3, hanya pemilik, hanya saat "Baru", tersembunyi dari warga lain), **pembuangan EXIF/GPS**, validasi foto, log append-only, CSRF, rate-limit login, dan **keamanan skema** (anon/authenticated Supabase tidak bisa membaca tabel atau memanggil fungsi; kuota/bukti/status ditegakkan oleh fungsi database).

Tes yang sama bisa dijalankan terhadap Postgres sungguhan lewat driver `pg` (jalur yang dipakai untuk Supabase). **Database itu dikosongkan**, jadi namanya wajib memuat `test`:
```bash
TEST_DATABASE_URL=postgresql://user:pass@host:5432/laporjalan_test npm test
```

### 2. Uji manual di browser

| # | Langkah | Hasil yang diharapkan |
|---|---|---|
| 1 | Login **Warga A**, klik titik hijau "#1 Sukun" | Foto Sebelum/Sesudah berdampingan + log kronologis |
| 2 | **Lapor jalan rusak** → klik peta → isi form → **Pilih foto bukti** (coba 4 file) | Maksimal 3 pratinjau; pesan batas muncul |
| 3 | Kirim | Titik merah baru di peta; "N foto bukti terunggah"; galeri bukti di detail |
| 4 | Kirim tanpa klik peta / deskripsi `<script>` / laporan ke-4 hari itu | Ditolak dengan pesan dari server |
| 5 | Login **Warga B**, buka laporan Warga A | Detail & before/after terlihat, **foto bukti dan nama pelapor tidak** |
| 6 | Login **Petugas**, buka laporan Baru → unggah foto **Sebelum** → **Tandai Diproses** | Titik kuning, log bertambah, bukti warga terlihat |
| 7 | **Tandai Selesai** sebelum foto Sesudah | "Unggah foto sesudah terlebih dahulu" |
| 8 | Unggah foto **Sesudah** → **Tandai Selesai** | Titik hijau; warga melihat before/after |
| 9 | Unggah `.txt`/`.html` yang diganti nama jadi `.png` | Ditolak ("Foto harus JPG/PNG maks 2 MB") |

### 3. Uji penolakan langsung ke API
```bash
B=http://127.0.0.1:3000; H='X-Requested-With: laporjalan'; J='Content-Type: application/json'
curl -s -c jar.txt -H "$H" -H "$J" -d '{"username":"warga_a","password":"warga123"}' $B/api/login

# keparahan 99 → 400
curl -s -b jar.txt -H "$H" -H "$J" $B/api/laporan \
  -d '{"kelurahan":"Klojen","deskripsi":"tes","keparahan":99,"latitude":-7.97,"longitude":112.63}'
# warga menyisipkan status "Selesai" → 403
curl -s -b jar.txt -H "$H" -H "$J" $B/api/laporan \
  -d '{"kelurahan":"Klojen","deskripsi":"tes","keparahan":1,"latitude":-7.97,"longitude":112.63,"status":"Selesai"}'
# warga mengunggah foto "sebelum" (khusus petugas) → 403
curl -s -b jar.txt -H "$H" -H "Content-Type: image/png" --data-binary @foto.png "$B/api/laporan/5/foto?jenis=sebelum"
# tanpa header X-Requested-With (mirip CSRF) → 403
curl -s -b jar.txt -H "$J" -d '{}' $B/api/logout
```

## Antarmuka

- **shadcn/ui** (tema teal, terang/gelap/ikuti sistem lewat tombol di header), responsif dari ponsel sampai desktop; kontrol form memakai `<select>` asli agar picker ponsel tetap nyaman.
- **Loading dan skeleton:** kerangka untuk aplikasi, peta, daftar, detail, form, dan foto; tombol berspinner dan nonaktif selama proses; toast untuk hasil aksi.
- **Lazy loading:** Dashboard, peta (Leaflet), detail, form, dan modal pratinjau dipecah menjadi potongan kode terpisah yang diunduh saat dibutuhkan; gambar memakai `loading="lazy"`.
- **Modal pratinjau foto:** klik foto mana pun (bukti, sebelum, sesudah, atau pratinjau sebelum diunggah) untuk memperbesar; navigasi sebelumnya/berikutnya, panah keyboard, Esc untuk menutup.

## Hak akses (RBAC)

Tiga peran, satu sumber kebenaran ([src/policy.js](src/policy.js)). Prinsip hak minimum: admin mengelola akun tetapi **tidak** mengubah data operasional.

| Aksi | Warga | Petugas | Admin |
|---|---|---|---|
| Lihat peta, daftar, detail, foto sebelum/sesudah, log | ✅ | ✅ | ✅ |
| Lihat nama pelapor | ❌ | ✅ | ✅ |
| Kirim laporan (maks 3/hari) | ✅ | ❌ | ❌ |
| Edit laporan | milik sendiri, status Baru | ❌ | ❌ |
| Unggah foto bukti | milik sendiri, status Baru, maks 3 | ❌ | ❌ |
| Lihat foto bukti | milik sendiri | semua | ❌ |
| Ubah status, catatan log, foto sebelum/sesudah | ❌ | ✅ | ❌ |
| Buat akun, ubah peran, lihat audit | ❌ | ❌ | ✅ |

Tiga lapis penegakan:
1. **Kebijakan terpusat:** semua handler memanggil `authorize(user, aksi, sumberDaya)`; tidak ada perbandingan peran langsung di `app.js` (dijaga oleh tes).
2. **Peran dibaca dari database di setiap request** (bukan dari cookie), jadi perubahan peran berlaku seketika pada sesi yang sedang berjalan.
3. **Fungsi database memverifikasi peran pelaku** (`BUKAN_WARGA`, `BUKAN_PETUGAS`, `BUKAN_ADMIN`, `BUKAN_PEMILIK`) sebagai lapisan kedua, sehingga bug di server tidak otomatis membuka akses.

Administrasi: admin tidak bisa mengubah peran dirinya sendiri; setiap pembuatan akun dan perubahan peran masuk ke `audit_log` yang **append-only** (dijaga trigger).

## Cara kerja dan struktur

| File | Isi |
|---|---|
| `supabase/schema.sql` | Tabel, fungsi (`buat_laporan`, `ubah_status`, `tambah_foto`), trigger log append-only, RLS tanpa policy, pencabutan hak `anon`/`authenticated` |
| `src/db.js` | Adapter Postgres: driver `pg` (Supabase) atau PGlite (lokal) |
| `src/store.js` | Semua query (berparameter) + terjemahan error database → HTTP |
| `src/files.js` | Penyimpanan foto: disk lokal atau Supabase Storage (bucket privat) |
| `src/image.js` | Membuang EXIF/GPS/komentar dari JPEG & PNG, menolak berkas rusak |
| `src/policy.js` | **Kebijakan akses tunggal**: matriks peran → aksi (RBAC) + aturan kepemilikan/status per sumber daya |
| `src/validate.js` | Aturan input (keparahan, deskripsi, koordinat Kota Malang, tipe foto, data akun baru) |
| `src/app.js` | API, sesi login, hak akses, CSP, CSRF |
| `scripts/setup-supabase.js` | Skema + bucket + seed opsional untuk project Supabase |
| `client/src/*.tsx` | React: `Dashboard`, `MapView`, `ListPanel`, `DetailPanel`, `ReportForm`, `BuktiPicker`, `AdminPanel` (pengguna + audit), `skeletons` |
| `client/src/components/ui/` | Komponen shadcn/ui (button, card, dialog, tabs, skeleton, sonner, dll.) |
| `client/src/components/photo*.tsx` | Thumbnail foto berskeleton + modal pratinjau (dimuat lazy) |
| `client/src/theme.tsx` | Tema terang/gelap/sistem (tanpa skrip inline, kompatibel CSP) |
| `test/api.test.js` | Tes yang memetakan kriteria PRD |

## Keamanan yang diterapkan

- **Server sebagai satu-satunya penjaga:** validasi dan izin dicek di server pada setiap request; tombol tersembunyi di UI bukan pengaman. Izin diputuskan di satu modul kebijakan dan ditegakkan ulang oleh fungsi database (lihat *Hak akses (RBAC)*).
- **Supabase:** connection string dan service role key hanya di `.env` server (di-gitignore) dan tidak ada di `/api/config`. Semua tabel memakai **RLS tanpa policy**, hak `anon`/`authenticated` dicabut (termasuk `EXECUTE` fungsi), sehingga anon key yang bocor tidak bisa membaca apa pun. Bucket foto **privat**; foto dikirim lewat server setelah izin dicek, tanpa URL publik.
- **Aturan rawan balapan di database:** kuota 3/hari (advisory lock), maks 3 bukti, "Selesai" butuh foto sesudah, perubahan status compare-and-set, log tidak bisa diubah/dihapus/di-truncate.
- **Foto:** tipe dicek dari isi berkas (magic bytes), maks 2 MB, **EXIF/GPS dibuang**. Foto bukti hanya terlihat oleh pelapor dan petugas.
- **Nama dan hash berkas:** setiap berkas disimpan dengan **nama acak 128-bit** buatan server (nama asli dari pengguna tidak pernah dibaca, disimpan, atau ditampilkan; antarmuka hanya menulis "Foto bukti 1" dan sejenisnya). **SHA-256** isi berkas disimpan di database dan **diverifikasi setiap kali foto disajikan**: berkas yang diubah di storage ditolak (HTTP 500) dan tidak sampai ke pengguna. Hash juga dipakai sebagai `ETag` untuk cache. Aset frontend (JS/CSS) juga bernama ber-hash dari Vite.
- Query berparameter (tidak ada penyambungan string); teks dirender sebagai teks oleh React; CSP `script-src 'self'`; password di-hash (scrypt); cookie `HttpOnly` + `SameSite=Strict`; login dibatasi 5 gagal/menit; CSRF lewat header + cek Origin.

## Batasan prototipe

- Sesi dan batas login disimpan di memori server: hilang saat restart dan tidak dibagi antar-instance.
- Foto bukti tidak bisa dihapus setelah terunggah, dan belum ada kompresi/pengubahan ukuran gambar.
- Tanpa `DATABASE_CA`, koneksi ke Supabase terenkripsi tetapi sertifikat server tidak diverifikasi. Isi `DATABASE_CA` untuk produksi.
- Belum ada HTTPS di server ini; jalankan di balik HTTPS dengan `NODE_ENV=production` (cookie `Secure`).
- Login masih akun demo (tabel `pengguna`), bukan Supabase Auth.
- Penolakan akses (403) belum dicatat di log audit; baru tindakan administrasi (akun dan peran) yang tercatat.
- Belum ada pembatasan petugas per kelurahan: semua petugas setara.
- Admin belum bisa menonaktifkan atau menghapus akun, dan belum ada fitur reset password.
- Jalur Supabase Storage (`src/files.js`) dan `npm run db:setup` belum bisa dijalankan terhadap project sungguhan oleh pembuatnya karena butuh kredensial; jalur `pg` ke Postgres dan skemanya sudah diuji (lihat di atas).
- Hosting tanpa disk tetap (mis. Netlify Functions) cocok bila memakai Supabase untuk data **dan** foto; server Node ini tetap perlu dijalankan sebagai proses/container.
