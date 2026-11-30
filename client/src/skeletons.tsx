import { Skeleton } from '@/components/ui/skeleton';

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <ul className="mt-3 grid gap-2" aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="rounded-xl border bg-card p-3">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
          <Skeleton className="mt-2.5 h-3 w-full" />
          <Skeleton className="mt-1.5 h-3 w-4/5" />
          <Skeleton className="mt-2.5 h-3 w-2/5" />
        </li>
      ))}
    </ul>
  );
}

export function DetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Memuat detail laporan" role="status">
      <Skeleton className="h-4 w-32" />
      <Skeleton className="mt-3 h-6 w-3/4" />
      <div className="mt-3 flex gap-2">
        <Skeleton className="h-5 w-16 rounded-full" />
        <Skeleton className="h-5 w-28" />
      </div>
      <Skeleton className="mt-4 h-4 w-full" />
      <Skeleton className="mt-2 h-4 w-5/6" />
      <div className="mt-6 grid grid-cols-2 gap-2">
        <Skeleton className="aspect-[4/3] rounded-lg" />
        <Skeleton className="aspect-[4/3] rounded-lg" />
      </div>
      <div className="mt-6 grid gap-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="grid gap-1.5">
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function FormSkeleton() {
  return (
    <div aria-busy="true" aria-label="Memuat formulir" role="status" className="grid gap-4">
      <Skeleton className="h-6 w-1/2" />
      <Skeleton className="h-9 w-full" />
      <div className="grid grid-cols-3 gap-2"><Skeleton className="h-10" /><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-9 w-40" />
    </div>
  );
}

// Kerangka halaman utuh saat sesi dan konfigurasi masih dimuat.
export function AppSkeleton() {
  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[46vh_1fr] lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-1" role="status" aria-label="Memuat aplikasi">
      <Skeleton className="size-full rounded-none" />
      <div className="border-t p-4 lg:border-l lg:border-t-0">
        <Skeleton className="h-9 w-full" />
        <ListSkeleton />
      </div>
    </div>
  );
}
