import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dropzone } from '@/components/dropzone';
import { PhotoThumb, PreviewHost, type PhotoItem } from '@/components/photo';
import { fmtBytes } from './ui';

interface Props {
  files: File[];
  onChange: (files: File[]) => void;
  max: number; // sisa slot yang boleh dipilih
  maxBytes: number;
  disabled?: boolean;
  onProblem: (message: string) => void;
  inputId?: string; // id input berkas (dipakai label dan pengujian)
  satuan?: string; // kata untuk pesan batas, mis. "foto bukti"
}

// Pemilih foto bukti: pratinjau kecil, klik untuk memperbesar di modal, tombol hapus per foto.
// Pengecekan di sini hanya untuk kenyamanan; server tetap memeriksa tipe dari isi berkas, ukuran, dan jumlah.
// Nama berkas asli hanya dipakai di pesan kesalahan lokal; yang tersimpan di server adalah nama acak buatan server.
export default function BuktiPicker({ files, onChange, max, maxBytes, disabled, onProblem, inputId = 'bukti', satuan = 'foto bukti' }: Props) {
  const [preview, setPreview] = useState<number | null>(null);
  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);

  const items: PhotoItem[] = files.map((f, i) => ({
    src: urls[i],
    title: `Pratinjau bukti ${i + 1}`,
    caption: `${fmtBytes(f.size)} · belum diunggah`,
  }));

  // Tipe dan ukuran sudah disaring Dropzone; di sini hanya batas jumlah. Satu slot: berkas baru menggantikan yang lama.
  function tambah(baru: File[]) {
    if (max === 1) { onChange([baru[0]]); return; }
    const next = [...files];
    for (const f of baru) {
      if (next.length >= max) { onProblem(`Maksimal ${max} ${satuan}`); break; }
      next.push(f);
    }
    onChange(next);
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
      <Dropzone
        id={inputId}
        multiple={max > 1}
        disabled={disabled || (full && max > 1)}
        maxSize={maxBytes}
        onFiles={tambah}
        onProblem={onProblem}
        hint={`${files.length}/${max} · JPG/PNG, maks ${maxBytes / 1024 / 1024} MB`}
        label={max > 1 ? 'Pilih atau tarik foto ke sini' : 'Pilih atau tarik satu foto ke sini'}
      />
      <PreviewHost items={items} index={preview} onIndexChange={setPreview} />
    </div>
  );
}
