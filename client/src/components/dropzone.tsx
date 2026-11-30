import { useDropzone, type FileRejection } from 'react-dropzone';
import { ImagePlus, UploadCloud } from 'lucide-react';
import { cn } from '@/lib/utils';

interface Props {
  id?: string;
  onFiles: (files: File[]) => void;
  onProblem?: (message: string) => void;
  maxSize: number; // byte
  multiple?: boolean;
  disabled?: boolean;
  hint?: string;
  label?: string;
  className?: string;
}

const ACCEPT = { 'image/png': ['.png'], 'image/jpeg': ['.jpg', '.jpeg'] };

function pesan(r: FileRejection, maxSize: number) {
  const kode = r.errors[0]?.code;
  if (kode === 'file-too-large') return `"${r.file.name}" lebih dari ${maxSize / 1024 / 1024} MB`;
  if (kode === 'file-invalid-type') return `"${r.file.name}" bukan JPG/PNG`;
  if (kode === 'too-many-files') return 'Terlalu banyak berkas dipilih';
  return `"${r.file.name}" tidak dapat dipakai`;
}

// Area tarik-dan-lepas foto (react-dropzone). Bisa diklik atau dioperasikan keyboard (Enter/Spasi).
// Pemeriksaan di sini hanya kenyamanan; server tetap memeriksa tipe dari isi berkas dan ukurannya.
export function Dropzone({ id, onFiles, onProblem, maxSize, multiple = true, disabled, hint, label, className }: Props) {
  const { getRootProps, getInputProps, isDragAccept, isDragReject, isFocused } = useDropzone({
    accept: ACCEPT,
    maxSize,
    multiple,
    disabled,
    onDrop: (accepted, rejected) => {
      if (rejected.length) onProblem?.(rejected.map((r) => pesan(r, maxSize)).join('. '));
      if (accepted.length) onFiles(accepted);
    },
  });

  return (
    <div
      {...getRootProps({
        role: 'button',
        tabIndex: disabled ? -1 : 0,
        'aria-label': label ?? (multiple ? 'Pilih atau tarik foto ke sini' : 'Pilih atau tarik satu foto ke sini'),
        'aria-disabled': disabled || undefined,
        className: cn(
          'flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border-2 border-dashed px-4 py-5 text-center transition-colors outline-none',
          'border-input hover:border-primary/60 hover:bg-accent/50',
          (isFocused || isDragAccept) && 'border-primary bg-accent/60',
          isDragReject && 'border-destructive bg-destructive/10',
          disabled && 'pointer-events-none opacity-50',
          className,
        ),
      })}
    >
      <input id={id} {...getInputProps()} />
      {isDragAccept ? <ImagePlus className="size-6 text-primary" aria-hidden /> : <UploadCloud className="size-6 text-muted-foreground" aria-hidden />}
      <p className="text-sm font-medium">{isDragReject ? 'Berkas ini tidak dapat dipakai' : isDragAccept ? 'Lepaskan untuk menambahkan' : 'Tarik foto ke sini, atau klik untuk memilih'}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
