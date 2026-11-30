import { useEffect, useState, type KeyboardEvent } from 'react';
import { ChevronLeft, ChevronRight, ImageOff } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { PhotoItem } from './photo';

interface Props {
  items: PhotoItem[];
  index: number;
  onIndexChange: (i: number | null) => void;
}

// Modal pratinjau foto: tombol sebelumnya/berikutnya, panah keyboard, Esc untuk menutup, fokus terkunci di dalam dialog.
export default function PhotoPreview({ items, index, onIndexChange }: Props) {
  const item = items[index];
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  useEffect(() => setState('loading'), [item?.src]);
  if (!item) return null;

  const go = (d: number) => onIndexChange((index + d + items.length) % items.length);
  const onKey = (e: KeyboardEvent) => {
    if (items.length < 2) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onIndexChange(null); }}>
      <DialogContent className="max-h-[92dvh] gap-3 sm:max-w-3xl" onKeyDown={onKey}>
        <DialogHeader>
          <DialogTitle>{item.title}</DialogTitle>
          <DialogDescription>
            {item.caption ?? 'Pratinjau foto'}
            {items.length > 1 && ` · ${index + 1} dari ${items.length}`}
          </DialogDescription>
        </DialogHeader>

        <div className="relative grid min-h-48 place-items-center overflow-hidden rounded-lg bg-muted">
          {state === 'loading' && <Skeleton className="absolute inset-0 rounded-none" />}
          {state === 'error' ? (
            <div className="grid place-items-center gap-2 p-10 text-sm text-muted-foreground">
              <ImageOff className="size-8" aria-hidden />
              Foto tidak dapat dimuat
            </div>
          ) : (
            <img
              key={item.src}
              src={item.src}
              alt={item.title}
              onLoad={() => setState('ok')}
              onError={() => setState('error')}
              className={`max-h-[65dvh] w-auto max-w-full object-contain transition-opacity duration-200 ${state === 'ok' ? 'opacity-100' : 'opacity-0'}`}
            />
          )}
          {items.length > 1 && (
            <>
              <Button type="button" variant="secondary" size="icon" aria-label="Foto sebelumnya" className="absolute left-2 top-1/2 -translate-y-1/2 opacity-90" onClick={() => go(-1)}>
                <ChevronLeft />
              </Button>
              <Button type="button" variant="secondary" size="icon" aria-label="Foto berikutnya" className="absolute right-2 top-1/2 -translate-y-1/2 opacity-90" onClick={() => go(1)}>
                <ChevronRight />
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
