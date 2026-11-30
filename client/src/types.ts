// Bentuk data yang dikirim server (lihat src/app.js: laporanView, logView, /api/config).
export type Peran = 'warga' | 'petugas' | 'admin';
export type Status = 'Baru' | 'Diproses' | 'Selesai';
export type Keparahan = 1 | 2 | 3;

export interface User {
  id: string;
  nama: string;
  peran: Peran;
  harus_ganti_password: boolean;
  wilayah: string[]; // wilayah tugas (hanya bermakna untuk petugas)
}

export interface Tiles {
  provider: 'maptiler' | 'osm';
  light: string;
  dark: string;
  attribution: string;
}

export interface Config {
  kelurahan: string[];
  bounds: { latMin: number; latMax: number; lngMin: number; lngMax: number };
  center: [number, number];
  status: Status[];
  maxPerHari: number;
  maxDeskripsi: number;
  maxCatatan: number;
  maxFotoBytes: number;
  maxBukti: number;
  tiles: Tiles;
}

export interface Laporan {
  id: number;
  kelurahan: string;
  deskripsi: string;
  keparahan: Keparahan;
  latitude: number;
  longitude: number;
  status: Status;
  tanggal: string;
  milik_saya: boolean;
  dapat_diedit: boolean;
  dapat_diproses: boolean; // petugas: laporan berada di wilayah tugasnya
  pelapor_nama?: string; // hanya dikirim ke petugas
}

export interface Foto {
  id: number;
  jenis: 'bukti' | 'sebelum' | 'sesudah';
  waktu: string;
}

export interface LogEntry {
  id: number;
  waktu: string;
  jenis: 'dibuat' | 'status' | 'catatan' | 'foto';
  status_dari: Status | null;
  status_ke: Status | null;
  catatan: string | null;
  foto_id: number | null;
  oleh: string;
}

export interface Detail extends Laporan {
  foto: Foto[];
  log: LogEntry[];
}

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Pengguna {
  id: string;
  username: string;
  nama: string;
  peran: Peran;
  aktif: boolean;
  harus_ganti_password: boolean;
  wilayah: string[];
}

export interface AuditEntry {
  id: number;
  waktu: string;
  aksi: string;
  sasaran: string | null;
  sasaran_username: string | null;
  detail: string | null;
  aktor_nama: string;
}

export interface Filter {
  status: '' | Status;
  kelurahan: string;
  saya: boolean;
  wilayah: boolean; // petugas: hanya laporan di wilayah tugas
}

export type View =
  | { mode: 'list' }
  | { mode: 'detail'; id: number }
  | { mode: 'form'; existing: Detail | null }
  | { mode: 'pengguna' }
  | { mode: 'audit' };

export type Notify = (message: string, isError?: boolean) => void;
