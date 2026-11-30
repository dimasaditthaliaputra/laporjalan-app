import { MapPinOff } from 'lucide-react';
import { KEPARAHAN, StatusBadge, fmtTime, kelurahanOptions } from './ui';
import { ListSkeleton } from './skeletons';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Combobox } from '@/components/combobox';
import { cn } from '@/lib/utils';
import type { Config, Filter, Laporan, User } from './types';

interface Props {
  user: User;
  config: Config;
  laporan: Laporan[];
  loaded: boolean;
  fetching: boolean;
  filter: Filter;
  onFilter: (f: Filter) => void;
  onOpen: (l: Laporan) => void;
}

export default function ListPanel({ user, config, laporan, loaded, fetching, filter, onFilter, onOpen }: Props) {
  return (
    <div>
      <h2 className="text-lg font-bold">{user.peran === 'warga' ? 'Pantau laporan warga' : user.peran === 'admin' ? 'Semua laporan (hanya baca)' : 'Semua laporan'}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {loaded ? `${laporan.length} laporan. ` : 'Memuat laporan… '}Klik titik di peta atau daftar untuk melihat progres.
      </p>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="fStatus" className="text-xs">Status</Label>
          <Combobox
            id="fStatus"
            value={filter.status}
            onChange={(v) => onFilter({ ...filter, status: v as Filter['status'] })}
            options={[{ value: '', label: 'Semua' }, ...config.status.map((s) => ({ value: s, label: s }))]}
            placeholder="Semua"
            searchPlaceholder="Cari status…"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="fKel" className="text-xs">Kelurahan</Label>
          <Combobox
            id="fKel"
            value={filter.kelurahan}
            onChange={(v) => onFilter({ ...filter, kelurahan: v })}
            options={[{ value: '', label: 'Semua' }, ...kelurahanOptions(config.kelurahan)]}
            placeholder="Semua"
            searchPlaceholder="Cari kelurahan atau kecamatan…"
          />
        </div>
      </div>

      {user.peran === 'warga' && (
        <div className="mt-3 flex items-center gap-2">
          <Checkbox id="fSaya" checked={filter.saya} onCheckedChange={(c) => onFilter({ ...filter, saya: c === true })} />
          <Label htmlFor="fSaya" className="font-medium">Hanya laporan saya</Label>
        </div>
      )}

      {user.peran === 'petugas' && (
        <div className="mt-3 grid gap-2">
          {user.wilayah.length === 0 ? (
            <p role="note" className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-sm text-destructive">
              Anda belum memiliki wilayah tugas, jadi belum dapat mengerjakan laporan. Hubungi admin.
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">Wilayah tugas: <span className="text-foreground">{user.wilayah.join(', ')}</span></p>
          )}
          <div className="flex items-center gap-2">
            <Checkbox id="fWilayah" checked={filter.wilayah} onCheckedChange={(c) => onFilter({ ...filter, wilayah: c === true })} />
            <Label htmlFor="fWilayah" className="font-medium">Hanya wilayah tugas saya</Label>
          </div>
        </div>
      )}

      {!loaded ? (
        <ListSkeleton />
      ) : laporan.length === 0 ? (
        <div className="mt-6 grid place-items-center gap-2 rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          <MapPinOff className="size-8" aria-hidden />
          Belum ada laporan untuk filter ini.
        </div>
      ) : (
        <ul className={cn('mt-3 grid gap-2 transition-opacity', fetching && 'pointer-events-none opacity-60')} aria-busy={fetching}>
          {laporan.map((l) => (
            <li key={l.id}>
              <button
                type="button"
                onClick={() => onOpen(l)}
                className="block w-full rounded-xl border bg-background px-3 py-2.5 text-left shadow-xs transition hover:border-primary/60 hover:bg-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <span className="flex items-center justify-between gap-2">
                  <strong>{`#${l.id} · ${l.kelurahan}`}</strong>
                  <StatusBadge status={l.status} />
                </span>
                <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{l.deskripsi}</p>
                <span className="text-xs text-muted-foreground">
                  {KEPARAHAN[l.keparahan]} · {fmtTime(l.tanggal)}
                </span>
                {l.milik_saya && <span className="text-xs font-bold text-primary"> · LAPORAN SAYA</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
