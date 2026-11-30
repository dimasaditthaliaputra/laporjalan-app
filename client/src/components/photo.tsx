import { lazy, Suspense, useState } from 'react';
import { ImageOff, ZoomIn } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

// Dialog pratinjau baru diunduh saat pertama kali foto diklik (code splitting).
export const PhotoPreview = lazy(() => import('./photo-preview'));

export interface PhotoItem {
  src: string;
  title: string; // mis. "Foto bukti 1"
  caption?: string;
}

interface ThumbProps {
  src: string;
  alt: string;
  onOpen?: () => void;
  className?: string;
  aspect?: string;
}

// Gambar dengan skeleton selama memuat, lazy-load bawaan browser, dan penanganan gagal-muat.
export function PhotoThumb({ src, alt, onOpen, className, aspect = 'aspect-[4/3]' }: ThumbProps) {
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  const body = (
    <>
      {state === 'loading' && <Skeleton className="absolute inset-0 rounded-none" />}
      {state === 'error' ? (
        <span className="absolute inset-0 grid place-items-center gap-1 bg-muted text-xs text-muted-foreground">
          <ImageOff className="size-5" aria-hidden />
          Gagal memuat
        </span>
      ) : (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          onLoad={() => setState('ok')}
          onError={() => setState('error')}
          className={cn('size-full object-cover transition-opacity duration-300', state === 'ok' ? 'opacity-100' : 'opacity-0')}
        />
      )}
      {onOpen && state === 'ok' && (
        <span className="pointer-events-none absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-black/60 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
          <ZoomIn className="size-3.5" aria-hidden />
        </span>
      )}
    </>
  );
  const box = cn('group relative block w-full overflow-hidden rounded-lg border bg-muted', aspect, className);
  return onOpen ? (
    <button type="button" onClick={onOpen} aria-label={`Perbesar: ${alt}`} className={cn(box, 'cursor-zoom-in focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none')}>
      {body}
    </button>
  ) : (
    <div className={box}>{body}</div>
  );
}

interface GalleryProps {
  items: PhotoItem[];
  index: number | null;
  onIndexChange: (i: number | null) => void;
}

// Pembungkus: hanya memuat kode dialog setelah ada foto yang dibuka.
export function PreviewHost({ items, index, onIndexChange }: GalleryProps) {
  if (index === null) return null;
  return (
    <Suspense fallback={null}>
      <PhotoPreview items={items} index={index} onIndexChange={onIndexChange} />
    </Suspense>
  );
}
