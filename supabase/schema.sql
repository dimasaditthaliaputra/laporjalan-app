-- Skema LaporJalan untuk Postgres (Supabase atau Postgres lokal tertanam).
-- Fungsi mengunci search_path (rekomendasi linter Supabase: function_search_path_mutable).
-- Idempotent: aman dijalankan berulang. Dijalankan otomatis oleh server saat start,
-- atau tempel manual di Supabase → SQL Editor.
--
-- Prinsip: server Node adalah satu-satunya klien. Semua tabel memakai Row Level Security TANPA policy,
-- jadi API publik Supabase (anon / authenticated) tidak bisa membaca atau menulis apa pun.
-- Aturan bisnis yang rawan balapan (kuota harian, maks foto bukti, status berurutan) DAN pemeriksaan peran,
-- status akun, serta wilayah tugas pelaku ditegakkan di fungsi di bawah, bukan hanya di kode server
-- (lapisan pertahanan kedua).

create table if not exists pengguna (
  id        text primary key,
  username  text not null unique,
  nama      text not null,
  peran     text not null,
  pass_salt text not null,
  pass_hash text not null
);
-- Daftar peran. Dibuat ulang agar database lama (yang hanya mengenal warga/petugas) mendapat peran admin.
alter table pengguna drop constraint if exists pengguna_peran_check;
alter table pengguna add constraint pengguna_peran_check check (peran in ('warga', 'petugas', 'admin'));
-- Status akun: nonaktif tidak bisa login dan semua aksinya ditolak; "dihapus" = dianonimkan (riwayat tetap utuh).
alter table pengguna add column if not exists aktif boolean not null default true;
alter table pengguna add column if not exists dihapus_pada timestamptz;
-- Akun baru / hasil reset wajib mengganti password sebelum memakai aplikasi.
alter table pengguna add column if not exists harus_ganti_password boolean not null default false;

-- Wilayah tugas petugas. Petugas tanpa baris di sini tidak bisa mengerjakan laporan apa pun (hak minimum).
create table if not exists petugas_wilayah (
  petugas_id text not null references pengguna(id),
  kelurahan  text not null,
  primary key (petugas_id, kelurahan)
);

create table if not exists laporan (
  id         serial primary key,
  pelapor_id text not null references pengguna(id),
  kelurahan  text not null,
  deskripsi  text not null check (char_length(deskripsi) between 1 and 500),
  keparahan  int  not null check (keparahan between 1 and 3),
  latitude   double precision not null,
  longitude  double precision not null,
  status     text not null default 'Baru' check (status in ('Baru', 'Diproses', 'Selesai')),
  tanggal    timestamptz not null,
  hari       text not null -- tanggal WIB (YYYY-MM-DD), dasar kuota harian
);
create index if not exists idx_laporan_pelapor_hari on laporan (pelapor_id, hari);

create table if not exists foto (
  id            serial primary key,
  laporan_id    int  not null references laporan(id),
  jenis         text not null check (jenis in ('bukti', 'sebelum', 'sesudah')),
  file          text not null unique, -- nama objek di Storage (acak, dibuat server)
  mime          text not null,
  diunggah_oleh text not null references pengguna(id),
  waktu         timestamptz not null
);
create index if not exists idx_foto_laporan on foto (laporan_id);
-- SHA-256 isi berkas (setelah metadata dibuang): dipakai memverifikasi integritas saat foto disajikan.
alter table foto add column if not exists sha256 text;

create table if not exists log_pengerjaan (
  id          serial primary key,
  laporan_id  int  not null references laporan(id),
  waktu       timestamptz not null,
  aktor_id    text not null references pengguna(id),
  jenis       text not null check (jenis in ('dibuat', 'status', 'catatan', 'foto')),
  status_dari text,
  status_ke   text,
  catatan     text check (catatan is null or char_length(catatan) <= 300),
  foto_id     int references foto(id)
);
create index if not exists idx_log_laporan on log_pengerjaan (laporan_id);

-- Jejak audit tindakan administrasi dan keamanan akun. Append-only.
create table if not exists audit_log (
  id       serial primary key,
  waktu    timestamptz not null,
  aktor_id text not null references pengguna(id),
  aksi     text not null,
  sasaran  text,
  detail   text
);

-- Sesi login disimpan di database (bukan memori) agar bekerja di serverless/Netlify Functions dan dapat dicabut.
-- Yang disimpan hanya hash SHA-256 token; token asli hanya ada di cookie pengguna.
create table if not exists sesi (
  token_hash text primary key,
  user_id    text not null references pengguna(id),
  exp        timestamptz not null
);
create index if not exists idx_sesi_user on sesi (user_id);
create index if not exists idx_sesi_exp on sesi (exp);

-- Pembatas percobaan login/ganti password (anti tebak password), juga di database agar berlaku lintas instance.
create table if not exists batas_percobaan (
  kunci      text primary key,
  jumlah     int not null,
  reset_pada timestamptz not null
);

-- Log dan audit append-only, ditegakkan di database.
create or replace function tolak_ubah_log() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'log tidak dapat diubah atau dihapus';
end;
$$;
drop trigger if exists log_append_only on log_pengerjaan;
create trigger log_append_only before update or delete on log_pengerjaan
  for each row execute function tolak_ubah_log();
drop trigger if exists log_no_truncate on log_pengerjaan;
create trigger log_no_truncate before truncate on log_pengerjaan
  for each statement execute function tolak_ubah_log();
drop trigger if exists audit_append_only on audit_log;
create trigger audit_append_only before update or delete on audit_log
  for each row execute function tolak_ubah_log();
drop trigger if exists audit_no_truncate on audit_log;
create trigger audit_no_truncate before truncate on audit_log
  for each statement execute function tolak_ubah_log();

-- Peran akun yang boleh bertindak: null bila akun tidak ada, nonaktif, atau sudah dihapus.
create or replace function peran_aktif(p_id text) returns text
language sql stable set search_path = public, pg_temp as $$
  select peran from pengguna where id = p_id and aktif and dihapus_pada is null
$$;

-- Apakah petugas ini ditugaskan di kelurahan tempat laporan berada.
create or replace function petugas_di_wilayah(p_petugas text, p_laporan int) returns boolean
language sql stable set search_path = public, pg_temp as $$
  select exists (
    select 1 from petugas_wilayah w join laporan l on l.kelurahan = w.kelurahan
     where w.petugas_id = p_petugas and l.id = p_laporan
  )
$$;

-- Buat laporan + log "dibuat" secara atomik, dengan kuota harian yang aman dari balapan. Hanya warga aktif.
create or replace function buat_laporan(
  p_pelapor text, p_kelurahan text, p_deskripsi text, p_keparahan int,
  p_lat double precision, p_lng double precision,
  p_waktu timestamptz, p_hari text, p_maks int
) returns int language plpgsql set search_path = public, pg_temp as $$
declare
  v_id int;
  v_n  int;
begin
  if peran_aktif(p_pelapor) is distinct from 'warga' then
    raise exception 'BUKAN_WARGA';
  end if;
  perform pg_advisory_xact_lock(hashtext('kuota:' || p_pelapor || ':' || p_hari));
  select count(*) into v_n from laporan where pelapor_id = p_pelapor and hari = p_hari;
  if v_n >= p_maks then
    raise exception 'KUOTA_HARIAN';
  end if;
  insert into laporan (pelapor_id, kelurahan, deskripsi, keparahan, latitude, longitude, status, tanggal, hari)
  values (p_pelapor, p_kelurahan, p_deskripsi, p_keparahan, p_lat, p_lng, 'Baru', p_waktu, p_hari)
  returning id into v_id;
  insert into log_pengerjaan (laporan_id, waktu, aktor_id, jenis, status_dari, status_ke, catatan)
  values (v_id, p_waktu, p_pelapor, 'dibuat', null, 'Baru', 'Laporan dibuat');
  return v_id;
end;
$$;

-- Edit laporan: hanya warga aktif pemilik, hanya saat status Baru. Mengembalikan false jika tidak memenuhi.
create or replace function edit_laporan(
  p_id int, p_user text, p_kelurahan text, p_deskripsi text, p_keparahan int,
  p_lat double precision, p_lng double precision
) returns boolean language plpgsql set search_path = public, pg_temp as $$
begin
  if peran_aktif(p_user) is distinct from 'warga' then
    raise exception 'BUKAN_WARGA';
  end if;
  update laporan
     set kelurahan = p_kelurahan, deskripsi = p_deskripsi, keparahan = p_keparahan, latitude = p_lat, longitude = p_lng
   where id = p_id and pelapor_id = p_user and status = 'Baru';
  return found;
end;
$$;

-- Ubah status (compare-and-set) + log. Hanya petugas aktif di wilayah laporan. "Selesai" wajib punya foto sesudah.
create or replace function ubah_status(
  p_id int, p_dari text, p_ke text, p_aktor text, p_catatan text, p_waktu timestamptz
) returns void language plpgsql set search_path = public, pg_temp as $$
begin
  if peran_aktif(p_aktor) is distinct from 'petugas' then
    raise exception 'BUKAN_PETUGAS';
  end if;
  if not exists (select 1 from laporan where id = p_id) then
    raise exception 'TIDAK_ADA';
  end if;
  if not petugas_di_wilayah(p_aktor, p_id) then
    raise exception 'DI_LUAR_WILAYAH';
  end if;
  if p_ke = 'Selesai' and not exists (select 1 from foto where laporan_id = p_id and jenis = 'sesudah') then
    raise exception 'FOTO_SESUDAH';
  end if;
  update laporan set status = p_ke where id = p_id and status = p_dari;
  if not found then
    raise exception 'STATUS_BERUBAH';
  end if;
  insert into log_pengerjaan (laporan_id, waktu, aktor_id, jenis, status_dari, status_ke, catatan)
  values (p_id, p_waktu, p_aktor, 'status', p_dari, p_ke, p_catatan);
end;
$$;

-- Catatan pengerjaan. Hanya petugas aktif di wilayah laporan.
create or replace function tambah_catatan(
  p_id int, p_aktor text, p_catatan text, p_waktu timestamptz
) returns void language plpgsql set search_path = public, pg_temp as $$
begin
  if peran_aktif(p_aktor) is distinct from 'petugas' then
    raise exception 'BUKAN_PETUGAS';
  end if;
  if not exists (select 1 from laporan where id = p_id) then
    raise exception 'TIDAK_ADA';
  end if;
  if not petugas_di_wilayah(p_aktor, p_id) then
    raise exception 'DI_LUAR_WILAYAH';
  end if;
  insert into log_pengerjaan (laporan_id, waktu, aktor_id, jenis, catatan)
  values (p_id, p_waktu, p_aktor, 'catatan', p_catatan);
end;
$$;

-- Tambah foto + log (tanda tangan lama tanpa sha256 dihapus agar tidak ada dua versi).
drop function if exists tambah_foto(int, text, text, text, text, timestamptz, text, int);
-- Bukti: hanya warga aktif pemilik, hanya saat status Baru, maksimal p_maks_bukti (dicek atomik).
-- Sebelum/sesudah: hanya petugas aktif di wilayah laporan; sesudah hanya saat status bukan Baru.
create or replace function tambah_foto(
  p_laporan int, p_jenis text, p_file text, p_mime text, p_user text,
  p_waktu timestamptz, p_catatan text, p_maks_bukti int, p_sha256 text default null
) returns int language plpgsql set search_path = public, pg_temp as $$
declare
  v_status  text;
  v_pelapor text;
  v_n       int;
  v_id      int;
begin
  select status, pelapor_id into v_status, v_pelapor from laporan where id = p_laporan for update;
  if v_status is null then
    raise exception 'TIDAK_ADA';
  end if;
  if p_jenis = 'bukti' then
    if peran_aktif(p_user) is distinct from 'warga' then
      raise exception 'BUKAN_WARGA';
    end if;
    if v_pelapor <> p_user then
      raise exception 'BUKAN_PEMILIK';
    end if;
    if v_status <> 'Baru' then
      raise exception 'BUKAN_BARU';
    end if;
    select count(*) into v_n from foto where laporan_id = p_laporan and jenis = 'bukti';
    if v_n >= p_maks_bukti then
      raise exception 'MAKS_BUKTI';
    end if;
  else
    if peran_aktif(p_user) is distinct from 'petugas' then
      raise exception 'BUKAN_PETUGAS';
    end if;
    if not petugas_di_wilayah(p_user, p_laporan) then
      raise exception 'DI_LUAR_WILAYAH';
    end if;
    if p_jenis = 'sesudah' and v_status = 'Baru' then
      raise exception 'SESUDAH_BARU';
    end if;
  end if;
  insert into foto (laporan_id, jenis, file, mime, diunggah_oleh, waktu, sha256)
  values (p_laporan, p_jenis, p_file, p_mime, p_user, p_waktu, p_sha256)
  returning id into v_id;
  insert into log_pengerjaan (laporan_id, waktu, aktor_id, jenis, catatan, foto_id)
  values (p_laporan, p_waktu, p_user, 'foto', p_catatan, v_id);
  return v_id;
end;
$$;

-- ---------- administrasi pengguna: hanya admin aktif; semuanya tercatat di audit_log ----------

create or replace function ubah_peran(
  p_aktor text, p_target text, p_peran text, p_waktu timestamptz
) returns void language plpgsql set search_path = public, pg_temp as $$
declare
  v_dari text;
begin
  if peran_aktif(p_aktor) is distinct from 'admin' then
    raise exception 'BUKAN_ADMIN';
  end if;
  if p_aktor = p_target then
    raise exception 'PERAN_SENDIRI'; -- mencegah admin mengunci dirinya sendiri atau naik/turun peran tanpa pengawasan
  end if;
  if p_peran not in ('warga', 'petugas', 'admin') then
    raise exception 'PERAN_TIDAK_VALID';
  end if;
  select peran into v_dari from pengguna where id = p_target and dihapus_pada is null for update;
  if v_dari is null then
    raise exception 'TIDAK_ADA';
  end if;
  if v_dari = p_peran then
    return;
  end if;
  update pengguna set peran = p_peran where id = p_target;
  -- Wilayah tugas hanya bermakna bagi petugas.
  if p_peran <> 'petugas' then
    delete from petugas_wilayah where petugas_id = p_target;
  end if;
  insert into audit_log (waktu, aktor_id, aksi, sasaran, detail)
  values (p_waktu, p_aktor, 'peran.diubah', p_target, v_dari || ' → ' || p_peran);
end;
$$;

create or replace function buat_pengguna(
  p_aktor text, p_id text, p_username text, p_nama text, p_peran text,
  p_salt text, p_hash text, p_waktu timestamptz
) returns void language plpgsql set search_path = public, pg_temp as $$
begin
  if peran_aktif(p_aktor) is distinct from 'admin' then
    raise exception 'BUKAN_ADMIN';
  end if;
  if p_peran not in ('warga', 'petugas', 'admin') then
    raise exception 'PERAN_TIDAK_VALID';
  end if;
  if exists (select 1 from pengguna where username = p_username) then
    raise exception 'PENGGUNA_ADA';
  end if;
  insert into pengguna (id, username, nama, peran, pass_salt, pass_hash, harus_ganti_password)
  values (p_id, p_username, p_nama, p_peran, p_salt, p_hash, true);
  insert into audit_log (waktu, aktor_id, aksi, sasaran, detail)
  values (p_waktu, p_aktor, 'pengguna.dibuat', p_id, p_username || ' (' || p_peran || ')');
end;
$$;

-- Aktifkan/nonaktifkan akun (dapat dibalik). Admin tidak boleh menonaktifkan dirinya sendiri.
create or replace function ubah_aktif(
  p_aktor text, p_target text, p_aktif boolean, p_waktu timestamptz
) returns void language plpgsql set search_path = public, pg_temp as $$
declare
  v_username text;
  v_sekarang boolean;
begin
  if peran_aktif(p_aktor) is distinct from 'admin' then
    raise exception 'BUKAN_ADMIN';
  end if;
  if p_aktor = p_target then
    raise exception 'AKUN_SENDIRI';
  end if;
  select username, aktif into v_username, v_sekarang from pengguna where id = p_target and dihapus_pada is null for update;
  if v_username is null then
    raise exception 'TIDAK_ADA';
  end if;
  if v_sekarang = p_aktif then
    return;
  end if;
  update pengguna set aktif = p_aktif where id = p_target;
  insert into audit_log (waktu, aktor_id, aksi, sasaran, detail)
  values (p_waktu, p_aktor, case when p_aktif then 'pengguna.diaktifkan' else 'pengguna.dinonaktifkan' end, p_target, v_username);
end;
$$;

-- "Hapus" akun = anonimkan: nama dan username diganti, password dikosongkan, akun dinonaktifkan permanen.
-- Baris tidak benar-benar dihapus agar laporan, foto, log, dan audit yang merujuknya tetap utuh.
create or replace function hapus_pengguna(
  p_aktor text, p_target text, p_waktu timestamptz
) returns void language plpgsql set search_path = public, pg_temp as $$
declare
  v_username text;
begin
  if peran_aktif(p_aktor) is distinct from 'admin' then
    raise exception 'BUKAN_ADMIN';
  end if;
  if p_aktor = p_target then
    raise exception 'AKUN_SENDIRI';
  end if;
  select username into v_username from pengguna where id = p_target and dihapus_pada is null for update;
  if v_username is null then
    raise exception 'TIDAK_ADA';
  end if;
  update pengguna
     set username = 'dihapus_' || substr(md5(id), 1, 10), nama = 'Akun dihapus', pass_salt = '', pass_hash = '',
         aktif = false, dihapus_pada = p_waktu, harus_ganti_password = false
   where id = p_target;
  delete from petugas_wilayah where petugas_id = p_target;
  insert into audit_log (waktu, aktor_id, aksi, sasaran, detail)
  values (p_waktu, p_aktor, 'pengguna.dihapus', p_target, v_username);
end;
$$;

-- Reset password oleh admin: password sementara (hash dibuat server) + wajib diganti saat login berikutnya.
create or replace function reset_password(
  p_aktor text, p_target text, p_salt text, p_hash text, p_waktu timestamptz
) returns void language plpgsql set search_path = public, pg_temp as $$
declare
  v_username text;
begin
  if peran_aktif(p_aktor) is distinct from 'admin' then
    raise exception 'BUKAN_ADMIN';
  end if;
  if p_aktor = p_target then
    raise exception 'AKUN_SENDIRI'; -- admin mengganti passwordnya sendiri lewat "Ganti password"
  end if;
  select username into v_username from pengguna where id = p_target and dihapus_pada is null for update;
  if v_username is null then
    raise exception 'TIDAK_ADA';
  end if;
  update pengguna set pass_salt = p_salt, pass_hash = p_hash, harus_ganti_password = true where id = p_target;
  insert into audit_log (waktu, aktor_id, aksi, sasaran, detail)
  values (p_waktu, p_aktor, 'password.direset', p_target, v_username);
end;
$$;

-- Ganti password sendiri (password lama diverifikasi di server sebelum memanggil fungsi ini).
create or replace function ganti_password(
  p_user text, p_salt text, p_hash text, p_waktu timestamptz
) returns void language plpgsql set search_path = public, pg_temp as $$
begin
  if peran_aktif(p_user) is null then
    raise exception 'AKUN_NONAKTIF';
  end if;
  update pengguna set pass_salt = p_salt, pass_hash = p_hash, harus_ganti_password = false where id = p_user;
  insert into audit_log (waktu, aktor_id, aksi, sasaran, detail)
  values (p_waktu, p_user, 'password.diganti', p_user, null);
end;
$$;

-- Atur wilayah tugas petugas (mengganti seluruh daftar). Hanya untuk akun berperan petugas.
create or replace function atur_wilayah(
  p_aktor text, p_target text, p_kelurahan text[], p_waktu timestamptz
) returns void language plpgsql set search_path = public, pg_temp as $$
begin
  if peran_aktif(p_aktor) is distinct from 'admin' then
    raise exception 'BUKAN_ADMIN';
  end if;
  if not exists (select 1 from pengguna where id = p_target and dihapus_pada is null) then
    raise exception 'TIDAK_ADA';
  end if;
  if not exists (select 1 from pengguna where id = p_target and peran = 'petugas') then
    raise exception 'BUKAN_PETUGAS_TARGET';
  end if;
  delete from petugas_wilayah where petugas_id = p_target;
  insert into petugas_wilayah (petugas_id, kelurahan)
  select p_target, k from (select distinct unnest(p_kelurahan) as k) s;
  insert into audit_log (waktu, aktor_id, aksi, sasaran, detail)
  values (p_waktu, p_aktor, 'wilayah.diatur', p_target,
          coalesce((select string_agg(kelurahan, ', ' order by kelurahan) from petugas_wilayah where petugas_id = p_target), '(kosong)'));
end;
$$;

-- RLS aktif tanpa policy: hanya role pemilik/service (server) yang bisa mengakses.
alter table pengguna        enable row level security;
alter table petugas_wilayah enable row level security;
alter table laporan         enable row level security;
alter table foto            enable row level security;
alter table log_pengerjaan  enable row level security;
alter table audit_log       enable row level security;
alter table sesi            enable row level security;
alter table batas_percobaan enable row level security;

-- Di Supabase, role anon/authenticated mendapat hak default pada objek baru di schema public.
-- Cabut semuanya, termasuk EXECUTE fungsi (yang secara bawaan terbuka untuk PUBLIC).
-- Daftar fungsi dibaca dari katalog sehingga fungsi baru otomatis ikut tercabut.
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('peran_aktif', 'petugas_di_wilayah', 'buat_laporan', 'edit_laporan', 'ubah_status',
                         'tambah_catatan', 'tambah_foto', 'ubah_peran', 'buat_pengguna', 'ubah_aktif',
                         'hapus_pengguna', 'reset_password', 'ganti_password', 'atur_wilayah', 'tolak_ubah_log')
  loop
    execute format('revoke all on function %s from public', f.sig);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on function %s from anon', f.sig);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('revoke all on function %s from authenticated', f.sig);
    end if;
  end loop;

  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on table pengguna, petugas_wilayah, laporan, foto, log_pengerjaan, audit_log, sesi, batas_percobaan from anon;
    revoke all on all sequences in schema public from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table pengguna, petugas_wilayah, laporan, foto, log_pengerjaan, audit_log, sesi, batas_percobaan from authenticated;
    revoke all on all sequences in schema public from authenticated;
  end if;
end;
$$;
