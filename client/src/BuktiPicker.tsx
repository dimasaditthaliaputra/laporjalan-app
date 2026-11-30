import { useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PhotoThumb, PreviewHost, type PhotoItem } from '@/components/photo';
import { fmtBytes } from './ui';

const OK_TYPES = ['image/png', 'image/jpeg'];

interface Props {
  files: File[];
  onChange: (files: File[]) => void;
  max: number; // sisa slot yang boleh dipilih
  maxBytes: number;
  disabled?: boolean;
  onProblem: (message: string) => void;
}

// Pemilih foto bukti: pratinjau kecil, klik untuk memperbesar di modal, tombol hapus per foto.
// Pengecekan di sini hanya untuk kenyamanan; server tetap memeriksa tipe dari isi berkas, ukuran, dan jumlah.
// Nama berkas asli hanya dipakai di pesan kesalahan lokal; yang tersimpan di server adalah nama acak buatan server.
export default function BuktiPicker({ files, onChange, max, maxBytes, disabled, onProblem }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);

  const items: PhotoItem[] = files.map((f, i) => ({
    src: urls[i],
    title: `Pratinjau bukti ${i + 1}`,
    caption: `${fmtBytes(f.size)} · belum diunggah`,
  }));

  function pick(list: FileList | null) {
    if (!list) return;
    const next = [...files];
    for (const f of Array.from(list)) {
      if (!OK_TYPES.includes(f.type)) { onProblem(`"${f.name}" bukan JPG/PNG`); continue; }
      if (f.size > maxBytes) { onProblem(`"${f.name}" lebih dari ${maxBytes / 1024 / 1024} MB`); continue; }
      if (next.length >= max) { onProblem(`Maksimal ${max} foto bukti`); break; }
      next.push(f);
    }
    onChange(next);
    if (input.current) input.current.value = ''; // izinkan memilih berkas yang sama lagi
  }

  const full = files.length >= max;

  return (
    <div>
      {urls.length > 0 && (
        <ul className="mb-2 grid grid-cols-3 gap-2">
          {urls.map((src, i) => (
            <li key={src} className="relative">
              <PhotoThumb src={src} alt={`Pratinjau bukti ${i + 1}`} aspect="aspect-square" onOpen={() => setPreview(i)} />
              <Button
                type="button"
                variant="secondary"
                size="icon-xs"
                aria-label={`Hapus bukti ${i + 1}`}
                disabled={disabled}
                onClick={() => onChange(files.filter((_, j) => j !== i))}
                className="absolute bottom-1 right-1 rounded-full bg-black/70 text-white hover:bg-black/90"
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <input ref={input} id="bukti" type="file" accept="image/png,image/jpeg" multiple className="sr-only" disabled={disabled || full} onChange={(e) => pick(e.target.files)} />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" disabled={disabled || full} onClick={() => input.current?.click()}>
          <ImagePlus aria-hidden />
          {files.length ? 'Tambah foto' : 'Pilih foto bukti'}
        </Button>
        <span className="text-xs text-muted-foreground">{files.length}/{max} · JPG/PNG, maks {maxBytes / 1024 / 1024} MB</span>
      </div>
      <PreviewHost items={items} index={preview} onIndexChange={setPreview} />
    </div>
  );
}
