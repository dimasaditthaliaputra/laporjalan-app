import type { ComponentProps } from 'react';
import { Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Keparahan, Peran, Status } from './types';

export const KEPARAHAN: Record<Keparahan, string> = { 1: 'Ringan', 2: 'Sedang', 3: 'Parah' };

// Kecamatan tiap kelurahan: membantu pencarian di dropdown (ketik "Lowokwaru" menemukan Dinoyo dan Sumbersari).
export const KECAMATAN: Record<string, string> = {
  Klojen: 'Klojen', Kauman: 'Klojen', 'Oro-oro Dowo': 'Klojen', 'Rampal Celaket': 'Klojen', Sukoharjo: 'Klojen',
  Blimbing: 'Blimbing', Dinoyo: 'Lowokwaru', Sumbersari: 'Lowokwaru', Sukun: 'Sukun', Bandungrejosari: 'Sukun',
  Kotalama: 'Kedungkandang', Sawojajar: 'Kedungkandang',
};

export const kelurahanOptions = (daftar: string[]) => daftar.map((k) => ({ value: k, label: k, hint: KECAMATAN[k] }));

export const PERAN_LABEL: Record<Peran, string> = { warga: 'Warga', petugas: 'Petugas', admin: 'Admin' };

// Warna marker peta (Leaflet butuh nilai warna langsung, bukan kelas CSS).
export const STATUS_COLOR: Record<Status, string> = { Baru: '#ef4444', Diproses: '#f59e0b', Selesai: '#22c55e' };

const BADGE: Record<Status, string> = {
  Baru: 'border-red-500/60 bg-red-500/10 text-red-700 dark:text-red-300',
  Diproses: 'border-amber-500/60 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  Selesai: 'border-green-600/60 bg-green-600/10 text-green-700 dark:text-green-300',
};

export const DOT: Record<Status, string> = { Baru: 'bg-red-500', Diproses: 'bg-amber-500', Selesai: 'bg-green-500' };

export function fmtTime(iso: string): string {
  return new Date(iso).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }) + ' WIB';
}

export function fmtBytes(n: number): string {
  return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

export function StatusBadge({ status }: { status: Status }) {
  return <Badge variant="outline" className={cn('font-semibold', BADGE[status])}>{status}</Badge>;
}

// Tombol dengan indikator loading: dinonaktifkan selama proses berjalan agar tidak terkirim dua kali.
export function LoadingButton({ loading, disabled, children, ...props }: ComponentProps<typeof Button> & { loading?: boolean }) {
  return (
    <Button disabled={loading || disabled} aria-busy={loading || undefined} {...props}>
      {loading && <Loader2 className="animate-spin" aria-hidden />}
      {children}
    </Button>
  );
}
