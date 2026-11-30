import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { call, errorMessage } from './api';
import ListPanel from './ListPanel';
import { DetailSkeleton, FormSkeleton, ListSkeleton } from './skeletons';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { Focus } from './MapView';
import type { Config, Detail, Filter, LatLng, Laporan, Notify, User, View } from './types';

// Bagian berat dimuat saat dibutuhkan (code splitting): peta (Leaflet), detail, dan form.
const MapView = lazy(() => import('./MapView'));
const DetailPanel = lazy(() => import('./DetailPanel'));
const ReportForm = lazy(() => import('./ReportForm'));
const AdminUsers = lazy(() => import('./AdminPanel').then((m) => ({ default: m.AdminUsers })));
const AdminAudit = lazy(() => import('./AdminPanel').then((m) => ({ default: m.AdminAudit })));

interface Props {
  user: User;
  config: Config;
}

export default function Dashboard({ user, config }: Props) {
  const [laporan, setLaporan] = useState<Laporan[]>([]);
  const [loaded, setLoaded] = useState(false); // false → skeleton daftar; true → daftar (dengan penanda "memuat" saat filter berubah)
  const [fetching, setFetching] = useState(false);
  const [filter, setFilter] = useState<Filter>({ status: '', kelurahan: '', saya: false, wilayah: false });
  const [view, setView] = useState<View>({ mode: 'list' });
  const [pin, setPin] = useState<LatLng | null>(null);
  const [focus, setFocus] = useState<Focus | null>(null);
  const alive = useRef(true);

  const notify: Notify = useCallback((message, isError = false) => {
    if (isError) toast.error(message, { duration: 8000 });
    else toast.success(message);
  }, []);

  const load = useCallback(async () => {
    const p = new URLSearchParams();
    if (filter.status) p.set('status', filter.status);
    if (filter.kelurahan) p.set('kelurahan', filter.kelurahan);
    if (filter.saya) p.set('saya', '1');
    if (filter.wilayah) p.set('wilayah', '1');
    setFetching(true);
    try {
      const rows = await call<Laporan[]>('GET', `/api/laporan?${p}`);
      if (alive.current) setLaporan(rows);
    } catch (ex) {
      notify(errorMessage(ex), true);
    } finally {
      if (alive.current) { setFetching(false); setLoaded(true); }
    }
  }, [filter, notify]);

  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { load(); }, [load]);

  const fly = (l: { latitude: number; longitude: number }) => setFocus({ lat: l.latitude, lng: l.longitude, n: Math.random() });

  const goList = () => { setView({ mode: 'list' }); setPin(null); };
  const goAdmin = (mode: 'pengguna' | 'audit') => { setView({ mode }); setPin(null); };
  const openDetail = (id: number) => { setView({ mode: 'detail', id }); setPin(null); };
  const openForm = (existing: Detail | null = null) => {
    setView({ mode: 'form', existing });
    setPin(existing ? { lat: existing.latitude, lng: existing.longitude } : null);
    toast.dismiss();
  };

  const formOpen = view.mode === 'form';

  return (
    <main className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[46vh_auto] lg:grid-cols-[minmax(0,1fr)_420px] lg:grid-rows-1">
      <Suspense fallback={<Skeleton className="size-full rounded-none" aria-label="Memuat peta" role="status" />}>
        <MapView config={config} laporan={laporan} formOpen={formOpen} pin={pin} onPick={setPin} onSelect={openDetail} focus={focus} />
      </Suspense>

      <aside className="min-h-0 overflow-y-auto border-t bg-card px-4 pb-8 pt-3 lg:border-l lg:border-t-0" aria-label="Panel laporan">
        <Tabs value={formOpen ? 'lapor' : view.mode === 'pengguna' || view.mode === 'audit' ? view.mode : 'daftar'}>
          <TabsList className="mb-4 w-full">
            <TabsTrigger value="daftar" onClick={goList}>Daftar laporan</TabsTrigger>
            {user.peran === 'warga' && (
              <TabsTrigger value="lapor" onClick={() => { if (!formOpen) openForm(); }}>Lapor jalan rusak</TabsTrigger>
            )}
            {user.peran === 'admin' && (
              <>
                <TabsTrigger value="pengguna" onClick={() => goAdmin('pengguna')}>Pengguna</TabsTrigger>
                <TabsTrigger value="audit" onClick={() => goAdmin('audit')}>Audit</TabsTrigger>
              </>
            )}
          </TabsList>

          <TabsContent value="daftar">
            {view.mode === 'list' && (
              <ListPanel
                user={user}
                config={config}
                laporan={laporan}
                loaded={loaded}
                fetching={fetching}
                filter={filter}
                onFilter={setFilter}
                onOpen={(l) => { openDetail(l.id); fly(l); }}
              />
            )}
            {view.mode === 'detail' && (
              <Suspense fallback={<DetailSkeleton />}>
                <DetailPanel key={view.id} id={view.id} user={user} config={config} onBack={goList} onEdit={openForm} onChanged={load} notify={notify} />
              </Suspense>
            )}
          </TabsContent>

          <TabsContent value="pengguna">
            {view.mode === 'pengguna' && (
              <Suspense fallback={<ListSkeleton rows={4} />}>
                <AdminUsers me={user} config={config} notify={notify} />
              </Suspense>
            )}
          </TabsContent>

          <TabsContent value="audit">
            {view.mode === 'audit' && (
              <Suspense fallback={<ListSkeleton rows={4} />}>
                <AdminAudit notify={notify} />
              </Suspense>
            )}
          </TabsContent>

          <TabsContent value="lapor">
            {view.mode === 'form' && (
              <Suspense fallback={<FormSkeleton />}>
                <ReportForm
                  key={view.existing?.id ?? 'baru'}
                  config={config}
                  existing={view.existing}
                  pin={pin}
                  onCancel={() => (view.existing ? openDetail(view.existing.id) : goList())}
                  onSaved={(saved, msg, isError) => {
                    load();
                    notify(msg, isError);
                    openDetail(saved.id);
                    fly(saved);
                  }}
                />
              </Suspense>
            )}
          </TabsContent>
        </Tabs>
      </aside>
    </main>
  );
}
