import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ImagePlus, Lock, Pencil } from 'lucide-react';
import { call, errorMessage } from './api';
import BuktiPicker from './BuktiPicker';
import { DetailSkeleton } from './skeletons';
import { KEPARAHAN, LoadingButton, StatusBadge, fmtTime } from './ui';
import { PhotoThumb, PreviewHost, type PhotoItem } from '@/components/photo';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Combobox } from '@/components/combobox';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import type { Config, Detail, Foto, LogEntry, Notify, User } from './types';

function logText(l: LogEntry): { what: string; note?: string | null } {
  if (l.jenis === 'status') return { what: `Status: ${l.status_dari} → ${l.status_ke}`, note: l.catatan };
  if (l.jenis === 'dibuat') return { what: 'Laporan dibuat' };
  if (l.jenis === 'foto') return { what: l.catatan || 'Foto diunggah' };
  return { what: 'Catatan pengerjaan', note: l.catatan };
}

interface Props {
  id: number;
  user: User;
  config: Config;
  onBack: () => void;
  onEdit: (d: Detail) => void;
  onChanged: () => void;
  notify: Notify;
}

export default function DetailPanel({ id, user, config, onBack, onEdit, onChanged, notify }: Props) {
  const [d, setD] = useState<Detail | null>(null);
  const [preview, setPreview] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setD(null);
    call<Detail>('GET', `/api/laporan/${id}`)
      .then((data) => { if (!cancelled) setD(data); })
      .catch((ex) => { if (!cancelled) { notify(errorMessage(ex), true); onBack(); } });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Semua foto yang boleh dilihat pengguna ini, dalam urutan tampil: sebelum, sesudah, lalu bukti.
  // Judul dibuat dari jenis dan urutan; nama berkas (acak, dari server) tidak pernah ditampilkan.
  const { items, indexOf } = useMemo(() => {
    const list: PhotoItem[] = [];
    const index = new Map<number, number>();
    if (d) {
      const latest = (jenis: Foto['jenis']) => [...d.foto].reverse().find((f) => f.jenis === jenis);
      const add = (f: Foto, title: string) => {
        index.set(f.id, list.length);
        list.push({ src: `/api/foto/${f.id}`, title, caption: `${title} · ${fmtTime(f.waktu)}` });
      };
      const sebelum = latest('sebelum');
      const sesudah = latest('sesudah');
      if (sebelum) add(sebelum, 'Foto sebelum');
      if (sesudah) add(sesudah, 'Foto sesudah');
      d.foto.filter((f) => f.jenis === 'bukti').forEach((f, i) => add(f, `Foto bukti ${i + 1}`));
    }
    return { items: list, indexOf: (fid: number) => index.get(fid) ?? null };
  }, [d]);

  if (!d) return <DetailSkeleton />;

  const updated = (data: Detail, msg?: string) => { setD(data); onChanged(); if (msg) notify(msg); };
  const bukti = d.foto.filter((f) => f.jenis === 'bukti');
  const sebelum = [...d.foto].reverse().find((f) => f.jenis === 'sebelum');
  const sesudah = [...d.foto].reverse().find((f) => f.jenis === 'sesudah');

  const slot = (foto: Foto | undefined, label: string) => (
    <figure className="m-0">
      {foto ? (
        <PhotoThumb src={`/api/foto/${foto.id}`} alt={`Foto ${label.toLowerCase()} perbaikan jalan laporan #${d.id}`} onOpen={() => setPreview(indexOf(foto.id))} />
      ) : (
        <div className="grid aspect-[4/3] w-full place-items-center rounded-lg border border-dashed bg-muted/50 p-2 text-center text-sm text-muted-foreground">
          Belum ada foto {label.toLowerCase()}
        </div>
      )}
      <figcaption className="mt-1 text-xs font-bold tracking-wide text-muted-foreground uppercase">{label}</figcaption>
    </figure>
  );

  return (
    <div>
      <Button type="button" variant="link" size="sm" className="-ml-2 h-auto px-2 py-1" onClick={onBack}>
        <ArrowLeft aria-hidden />
        Kembali ke daftar
      </Button>
      <h2 className="mt-1 text-lg font-bold">{`Laporan #${d.id} · ${d.kelurahan}`}</h2>
      <div className="my-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
        <StatusBadge status={d.status} />
        <span>Keparahan: {KEPARAHAN[d.keparahan]}</span>
        <span>{fmtTime(d.tanggal)}</span>
        {d.pelapor_nama && <span>Pelapor: {d.pelapor_nama}</span>}
      </div>
      <p className="my-2 wrap-break-word whitespace-pre-wrap">{d.deskripsi}</p>
      {d.dapat_diedit && (
        <Button type="button" variant="outline" size="sm" onClick={() => onEdit(d)}>
          <Pencil aria-hidden />
          Edit laporan
        </Button>
      )}

      {(bukti.length > 0 || d.dapat_diedit) && (
        <section className="mt-5">
          <Separator className="mb-4" />
          <h3 className="font-bold">Foto bukti dari pelapor</h3>
          <p className="text-xs text-muted-foreground">Hanya terlihat oleh pelapor dan petugas.</p>
          {bukti.length > 0 ? (
            <ul className="mt-2 grid grid-cols-3 gap-2">
              {bukti.map((f, i) => (
                <li key={f.id}>
                  <PhotoThumb src={`/api/foto/${f.id}`} alt={`Foto bukti ${i + 1} laporan #${d.id}`} aspect="aspect-square" onOpen={() => setPreview(indexOf(f.id))} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">Belum ada foto bukti.</p>
          )}
          {d.dapat_diedit && bukti.length < config.maxBukti && (
            <TambahBukti d={d} config={config} sisa={config.maxBukti - bukti.length} onUpdated={updated} notify={notify} />
          )}
        </section>
      )}

      <section className="mt-5">
        <Separator className="mb-4" />
        <h3 className="font-bold">Sebelum &amp; sesudah</h3>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {slot(sebelum, 'Sebelum')}
          {slot(sesudah, 'Sesudah')}
        </div>
      </section>

      <section className="mt-5">
        <Separator className="mb-4" />
        <h3 className="font-bold">Log pengerjaan</h3>
        <ol className="mt-3 grid gap-3 border-l-2 pl-4">
          {d.log.map((l) => {
            const { what, note } = logText(l);
            return (
              <li key={l.id} className="relative before:absolute before:top-1.5 before:left-[-1.4rem] before:size-2.5 before:rounded-full before:bg-primary">
                <div className="text-xs text-muted-foreground">{fmtTime(l.waktu)} · {l.oleh}</div>
                <div className="font-semibold">{what}</div>
                {note && <p className="wrap-break-word">{note}</p>}
              </li>
            );
          })}
        </ol>
      </section>

      {user.peran === 'petugas' && (d.dapat_diproses ? (
        <PetugasControls d={d} config={config} onUpdated={updated} notify={notify} />
      ) : (
        <div role="note" className="mt-6 flex items-start gap-2 rounded-lg border bg-muted/50 p-3 text-sm text-muted-foreground">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>Laporan ini di luar wilayah tugas Anda, jadi hanya dapat dilihat. Nama pelapor dan foto bukti juga disembunyikan.</span>
        </div>
      ))}

      <PreviewHost items={items} index={preview} onIndexChange={setPreview} />
    </div>
  );
}

interface ControlsProps {
  d: Detail;
  config: Config;
  onUpdated: (d: Detail, msg?: string) => void;
  notify: Notify;
}

function PetugasControls({ d, config, onUpdated, notify }: ControlsProps) {
  const next = config.status[config.status.indexOf(d.status) + 1];
  const [statusNote, setStatusNote] = useState('');
  const [logNote, setLogNote] = useState('');
  const [jenis, setJenis] = useState<Foto['jenis']>('sebelum');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<'' | 'status' | 'note' | 'foto'>('');

  async function run(which: 'status' | 'note' | 'foto', fn: () => Promise<void>) {
    setBusy(which);
    try { await fn(); } catch (ex) { notify(errorMessage(ex), true); } finally { setBusy(''); }
  }

  const changeStatus = () => run('status', async () => {
    const data = await call<Detail>('POST', `/api/laporan/${d.id}/status`, { body: { status: next, catatan: statusNote } });
    setStatusNote('');
    onUpdated(data, `Status diubah menjadi ${next}`);
  });

  const addNote = () => run('note', async () => {
    const data = await call<Detail>('POST', `/api/laporan/${d.id}/catatan`, { body: { catatan: logNote } });
    setLogNote('');
    onUpdated(data, 'Catatan ditambahkan ke log');
  });

  const upload = () => run('foto', async () => {
    if (!file) throw new Error('Pilih berkas foto terlebih dahulu');
    if (file.size > config.maxFotoBytes) throw new Error('Foto harus JPG/PNG maks 2 MB');
    const data = await call<Detail>('POST', `/api/laporan/${d.id}/foto?jenis=${jenis}`, { raw: file });
    setFile(null);
    onUpdated(data, `Foto ${jenis} diunggah`);
  });

  return (
    <Card className="mt-6 gap-4 py-4">
      <CardHeader className="px-4">
        <CardTitle>Tindakan petugas</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-5 px-4">
        <div className="grid gap-2">
          <Label htmlFor="fotoJenis">Unggah foto (JPG/PNG, maks 2 MB)</Label>
          <Combobox
            id="fotoJenis"
            value={jenis}
            onChange={(v) => setJenis(v as Foto['jenis'])}
            options={[
              { value: 'sebelum', label: 'Sebelum' },
              { value: 'sesudah', label: 'Sesudah', hint: d.status === 'Baru' ? 'setelah Diproses' : undefined, disabled: d.status === 'Baru' },
            ]}
            searchPlaceholder="Cari jenis foto…"
          />
          <BuktiPicker files={file ? [file] : []} onChange={(f) => setFile(f[0] ?? null)} max={1} maxBytes={config.maxFotoBytes} disabled={!!busy} onProblem={(m) => notify(m, true)} inputId="fotoFile" satuan="foto" />
          <LoadingButton type="button" variant="outline" loading={busy === 'foto'} disabled={!!busy} onClick={upload}>Unggah foto</LoadingButton>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="stNote">Ubah status</Label>
          <Input id="stNote" maxLength={config.maxCatatan} placeholder="Catatan (opsional)" value={statusNote} onChange={(e) => setStatusNote(e.target.value)} />
          <LoadingButton type="button" loading={busy === 'status'} disabled={!!busy || !next} onClick={changeStatus}>
            {next ? `Tandai ${next}` : 'Sudah selesai'}
          </LoadingButton>
          {d.status !== 'Selesai' && <p className="text-sm text-muted-foreground">Status "Selesai" memerlukan foto sesudah.</p>}
        </div>

        <div className="grid gap-2">
          <Label htmlFor="logNote">Catatan log</Label>
          <Textarea id="logNote" rows={2} maxLength={config.maxCatatan} placeholder="Catatan pengerjaan" value={logNote} onChange={(e) => setLogNote(e.target.value)} />
          <LoadingButton type="button" variant="outline" loading={busy === 'note'} disabled={!!busy} onClick={addNote}>Tambah catatan</LoadingButton>
        </div>
      </CardContent>
    </Card>
  );
}

interface TambahProps {
  d: Detail;
  config: Config;
  sisa: number;
  onUpdated: (d: Detail, msg?: string) => void;
  notify: Notify;
}

// Pemilik laporan berstatus "Baru" dapat menambah bukti (mis. jika ada yang gagal terunggah saat melapor).
function TambahBukti({ d, config, sisa, onUpdated, notify }: TambahProps) {
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);

  async function upload() {
    setBusy(true);
    let latest: Detail | null = null;
    let ok = 0;
    for (const f of files) {
      try {
        latest = await call<Detail>('POST', `/api/laporan/${d.id}/foto?jenis=bukti`, { raw: f });
        ok++;
      } catch (ex) {
        notify(errorMessage(ex), true);
        break;
      }
    }
    if (latest) onUpdated(latest, `${ok} foto bukti terunggah`);
    setFiles([]);
    setBusy(false);
  }

  return (
    <div className="mt-3 grid gap-2">
      <BuktiPicker files={files} onChange={setFiles} max={sisa} maxBytes={config.maxFotoBytes} disabled={busy} onProblem={(m) => notify(m, true)} />
      {files.length > 0 && (
        <LoadingButton type="button" loading={busy} onClick={upload}>
          {!busy && <ImagePlus aria-hidden />}
          {busy ? 'Mengunggah…' : 'Unggah bukti'}
        </LoadingButton>
      )}
    </div>
  );
}
