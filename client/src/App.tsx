import { lazy, Suspense, useEffect, useState } from 'react';
import { KeyRound, LogOut, MapPinned } from 'lucide-react';
import { call, setUnauthorizedHandler } from './api';
import { useRoute } from './route';
import { AppSkeleton } from './skeletons';
import { PERAN_LABEL } from './ui';
import { Wordmark } from './site/parts';
import { ThemeToggle } from '@/components/theme-toggle';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Toaster } from '@/components/ui/sonner';
import { toast } from 'sonner';
import type { Config, User } from './types';

// Bagian besar dimuat saat dibutuhkan: pengunjung belum login tidak mengunduh Dashboard/peta,
// dan pengguna yang sudah login tidak mengunduh GSAP/landing.
const Landing = lazy(() => import('./site/Landing'));
const Login = lazy(() => import('./Login'));
const Dashboard = lazy(() => import('./Dashboard'));
const ChangePassword = lazy(() => import('./ChangePassword'));

const Splash = () => (
  <div role="status" aria-label="Memuat" className="grid min-h-dvh place-items-center bg-ink">
    <Wordmark className="animate-pulse text-[28px]" />
  </div>
);

export default function App() {
  const { path, navigate } = useRoute();
  const [config, setConfig] = useState<Config | null>(null);
  const [user, setUser] = useState<User | null | undefined>(undefined); // undefined = memuat, null = belum login
  const [fatal, setFatal] = useState('');
  const [gantiPw, setGantiPw] = useState(false); // dialog ganti password sukarela

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    (async () => {
      try {
        setConfig(await call<Config>('GET', '/api/config'));
        try {
          setUser(await call<User>('GET', '/api/me'));
        } catch {
          setUser(null);
        }
      } catch {
        setFatal('Tidak dapat terhubung ke server.');
        setUser(null);
      }
    })();
  }, []);

  // Sudah login: halaman publik tidak relevan; /masuk dialihkan ke aplikasi.
  useEffect(() => { if (user && path !== '/') navigate('/', { replace: true }); }, [user, path, navigate]);

  useEffect(() => {
    document.title = user ? 'LaporJalan' : path === '/masuk' ? 'Masuk · LaporJalan' : 'LaporJalan · Lapor jalan rusak, terlacak';
  }, [user, path]);

  async function logout() {
    try { await call('POST', '/api/logout'); } catch { /* abaikan */ }
    setUser(null);
    navigate('/');
  }

  // --- halaman publik (belum login) ---
  if (user === undefined) return <Splash />;
  if (user === null) {
    return (
      <Suspense fallback={<Splash />}>
        {path === '/masuk'
          ? <Login onLogin={(u) => { setUser(u); navigate('/', { replace: true }); }} onBack={() => navigate('/')} initialError={fatal} />
          : <Landing onLogin={() => navigate('/masuk')} />}
      </Suspense>
    );
  }

  // --- aplikasi (sudah login) ---
  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b bg-card px-4">
        <div className="flex items-center gap-2 text-xl font-extrabold tracking-tight">
          <MapPinned className="size-5 text-primary" aria-hidden />
          <span>Lapor<span className="text-primary">Jalan</span></span>
        </div>
        <div className="flex items-center gap-1.5 text-sm">
          <span className="hidden max-w-40 truncate sm:inline">{user.nama}</span>
          <Badge variant="outline" className="border-primary/50 font-semibold text-primary">{PERAN_LABEL[user.peran]}</Badge>
          <Button type="button" variant="outline" size="sm" onClick={logout}>
            <LogOut aria-hidden />
            <span className="max-sm:sr-only">Keluar</span>
          </Button>
          <Button type="button" variant="ghost" size="icon" aria-label="Ganti password" title="Ganti password" onClick={() => setGantiPw(true)}>
            <KeyRound />
          </Button>
          <ThemeToggle />
        </div>
      </header>

      {/* Akun baru / hasil reset: data aplikasi tidak dimuat sampai password sementara diganti. */}
      {config && !user.harus_ganti_password ? (
        <Suspense fallback={<AppSkeleton />}>
          <Dashboard user={user} config={config} />
        </Suspense>
      ) : (
        <AppSkeleton />
      )}

      {(user.harus_ganti_password || gantiPw) && (
        <Suspense fallback={null}>
          <ChangePassword
            open
            forced={user.harus_ganti_password}
            onOpenChange={setGantiPw}
            onDone={() => {
              setUser({ ...user, harus_ganti_password: false });
              setGantiPw(false);
              toast.success('Password diganti.');
            }}
          />
        </Suspense>
      )}

      <Toaster position="top-center" richColors closeButton />
    </div>
  );
}
