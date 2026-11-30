import { useState, type SyntheticEvent } from 'react';
import { CircleAlert, MapPin } from 'lucide-react';
import { call, errorMessage } from './api';
import BuktiPicker from './BuktiPicker';
import { KEPARAHAN, LoadingButton } from './ui';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';
import type { Config, Detail, Keparahan, LatLng } from './types';

interface Props {
  config: Config;
  existing: Detail | null;
  pin: LatLng | null;
  onSaved: (saved: Detail, message: string, isError?: boolean) => void;
  onCancel: () => void;
}

export default function ReportForm({ config, existing, pin, onSaved, onCancel }: Props) {
  const [kelurahan, setKelurahan] = useState(existing?.kelurahan ?? '');
  const [deskripsi, setDeskripsi] = useState(existing?.deskripsi ?? '');
  const [keparahan, setKeparahan] = useState<Keparahan | null>(existing?.keparahan ?? null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [bukti, setBukti] = useState<File[]>([]);
  const sudahAda = existing ? existing.foto.filter((f) => f.jenis === 'bukti').length : 0;
  const sisaBukti = Math.max(0, config.maxBukti - sudahAda);

  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    // Pesan penolakan berasal dari server (sumber kebenaran validasi).
    const body = { kelurahan, deskripsi, keparahan, latitude: pin ? pin.lat : null, longitude: pin ? pin.lng : null };
    try {
      const saved = existing
        ? await call<Detail>('PATCH', `/api/laporan/${existing.id}`, { body })
        : await call<Detail>('POST', '/api/laporan', { body });
      // Laporan sudah tersimpan; foto bukti diunggah satu per satu. Kegagalan satu foto tidak membatalkan laporan.
      let latest = saved;
      const gagal: string[] = [];
      for (const [i, f] of bukti.entries()) {
        setProgress(`Mengunggah foto ${i + 1} dari ${bukti.length}…`);
        try {
          latest = await call<Detail>('POST', `/api/laporan/${saved.id}/foto?jenis=bukti`, { raw: f });
        } catch (ex) {
          gagal.push(`foto ${i + 1}: ${errorMessage(ex)}`);
        }
      }
      const base = existing ? 'Perubahan disimpan.' : 'Laporan terkirim. Titik baru muncul di peta.';
      if (gagal.length) onSaved(latest, `${base} ${gagal.length} foto gagal diunggah (${gagal[0]}). Tambahkan lagi dari halaman detail.`, true);
      else onSaved(latest, bukti.length ? `${base} ${bukti.length} foto bukti terunggah.` : base);
    } catch (ex) {
      setError(errorMessage(ex));
      setBusy(false);
      setProgress('');
    }
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <div>
        <h2 className="text-lg font-bold">{existing ? `Edit laporan #${existing.id}` : 'Lapor jalan rusak'}</h2>
        <p className="mt-1 text-sm text-muted-foreground">Maksimal {config.maxPerHari} laporan per hari.</p>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="kel">Kelurahan</Label>
        <NativeSelect id="kel" className="w-full" required value={kelurahan} onChange={(e) => setKelurahan(e.target.value)}>
          <NativeSelectOption value="">Pilih kelurahan…</NativeSelectOption>
          {config.kelurahan.map((k) => <NativeSelectOption key={k} value={k}>{k}</NativeSelectOption>)}
        </NativeSelect>
      </div>

      <div className="grid gap-2">
        <span className="text-sm leading-none font-medium">Tingkat keparahan</span>
        <RadioGroup
          aria-label="Keparahan"
          className="grid grid-cols-3 gap-2"
          value={keparahan ? String(keparahan) : ''}
          onValueChange={(v) => setKeparahan(Number(v) as Keparahan)}
        >
          {([1, 2, 3] as const).map((n) => (
            <Label key={n} htmlFor={`sev${n}`} className="cursor-pointer gap-2 rounded-lg border p-2.5 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent">
              <RadioGroupItem id={`sev${n}`} value={String(n)} />
              {n} · {KEPARAHAN[n]}
            </Label>
          ))}
        </RadioGroup>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="desc">Deskripsi</Label>
        <Textarea id="desc" rows={4} maxLength={config.maxDeskripsi} required placeholder="Contoh: lubang besar di depan SDN 2" value={deskripsi} onChange={(e) => setDeskripsi(e.target.value)} />
        <div className="text-right text-xs text-muted-foreground">{[...deskripsi].length}/{config.maxDeskripsi}</div>
      </div>

      <div className="grid gap-2">
        <span className="text-sm leading-none font-medium">Foto bukti (opsional)</span>
        {sisaBukti > 0 ? (
          <BuktiPicker files={bukti} onChange={setBukti} max={sisaBukti} maxBytes={config.maxFotoBytes} disabled={busy} onProblem={setError} />
        ) : (
          <p className="text-sm text-muted-foreground">Sudah {sudahAda} foto bukti (maksimal {config.maxBukti}).</p>
        )}
      </div>

      <div className="grid gap-2">
        <span className="text-sm leading-none font-medium">Lokasi</span>
        <p id="pinInfo" className={`flex items-center gap-1.5 text-sm ${pin ? 'font-semibold text-primary' : 'text-muted-foreground'}`}>
          <MapPin className="size-4" aria-hidden />
          {pin ? `Lokasi dipilih: ${pin.lat.toFixed(5)}, ${pin.lng.toFixed(5)}` : 'Klik peta untuk menandai titik jalan yang rusak.'}
        </p>
      </div>

      {error && (
        <Alert variant="destructive" role="alert">
          <CircleAlert aria-hidden />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {busy && progress && <p role="status" className="text-sm text-muted-foreground">{progress}</p>}

      <div className="flex flex-wrap gap-2">
        <LoadingButton type="submit" loading={busy}>{existing ? 'Simpan perubahan' : 'Kirim laporan'}</LoadingButton>
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>Batal</Button>
      </div>
    </form>
  );
}
