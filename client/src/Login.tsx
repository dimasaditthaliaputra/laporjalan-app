import { useEffect, useRef, useState, type KeyboardEvent, type SyntheticEvent } from 'react';
import { ArrowLeft, CircleAlert, Eye, EyeOff, TriangleAlert } from 'lucide-react';
import { call, errorMessage } from './api';
import { Liquid3D, Orb3D, Pill3D } from './site/Blobs';
import { gsap, MOTION_OK, useGSAP } from './site/gsap';
import { CtaButton, Eyebrow, Pill, Wordmark } from './site/parts';
import type { User } from './types';

const DEMO = [
  { label: 'Warga A', u: 'warga_a', p: 'warga123' },
  { label: 'Warga B', u: 'warga_b', p: 'warga123' },
  { label: 'Petugas A', u: 'petugas', p: 'petugas123' },
  { label: 'Petugas B', u: 'petugas_b', p: 'petugas123' },
  { label: 'Admin', u: 'admin', p: 'password-kuat-minimal-8' },
];

const TAGLINES = ['Satu peta untuk semua laporan.', 'Bukti foto, tanpa data lokasi.', 'Setiap langkah tercatat.', 'Warga melapor, petugas mengerjakan.'];

interface Props {
  onLogin: (user: User) => void;
  onBack: () => void;
  initialError?: string;
}

const FIELD = 'h-14 w-full rounded-lg border border-hair bg-transparent px-4 font-site text-[19px] leading-none text-cream placeholder:text-chalk transition-colors hover:border-chalk focus:border-cream focus:outline-none aria-[invalid=true]:border-orangey';

export default function Login({ onLogin, onBack, initialError = '' }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const userInput = useRef<HTMLInputElement>(null);
  const submitWrap = useRef<HTMLDivElement>(null);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [reveal, setReveal] = useState(false);
  const [caps, setCaps] = useState(false);
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);
  const [tagline, setTagline] = useState(0);

  // Animasi masuk: huruf judul naik dari balik topeng, formulir muncul berurutan, bentuk 3D melayang.
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      gsap.timeline({ defaults: { ease: 'power4.out' } })
        .from('.lg-char', { yPercent: 120, rotate: 5, duration: 1.1, stagger: 0.05 })
        .from('[data-shape]', { scale: 0.5, opacity: 0, duration: 1.3, stagger: 0.1, ease: 'elastic.out(1, 0.8)' }, 0.1)
        .from('[data-form-item]', { y: 28, opacity: 0, duration: 0.7, stagger: 0.07 }, 0.3);
      gsap.utils.toArray<HTMLElement>('[data-float]').forEach((el, i) => {
        gsap.to(el, { y: i % 2 ? -18 : 18, rotate: i % 2 ? 4 : -4, duration: 3.4 + i * 0.6, ease: 'sine.inOut', repeat: -1, yoyo: true });
      });
      gsap.to('[data-morph]', { borderRadius: '42% 58% 46% 54% / 55% 42% 58% 45%', duration: 4.5, ease: 'sine.inOut', repeat: -1, yoyo: true });
    });
    return () => mm.revert();
  }, { scope: root });

  // Kalimat di panel kiri bergantian dengan transisi halus.
  useEffect(() => {
    if (!matchMedia(MOTION_OK).matches) return;
    const t = setInterval(() => {
      gsap.to('[data-tagline]', { opacity: 0, y: -12, duration: 0.35, onComplete: () => {
        setTagline((n) => (n + 1) % TAGLINES.length);
        gsap.fromTo('[data-tagline]', { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.45 });
      } });
    }, 3600);
    return () => clearInterval(t);
  }, []);

  useEffect(() => { userInput.current?.focus({ preventScroll: true }); }, []);

  // Kartu bergetar saat login gagal (dilewati bila pengguna meminta gerak berkurang).
  function shake() {
    if (matchMedia(MOTION_OK).matches && card.current) {
      gsap.fromTo(card.current, { x: 0 }, { keyframes: { x: [0, -12, 11, -8, 6, -3, 0] }, duration: 0.5, ease: 'power2.out' });
    }
  }

  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      onLogin(await call<User>('POST', '/api/login', { body: { username: username.trim(), password } }));
    } catch (ex) {
      setError(errorMessage(ex));
      setBusy(false);
      shake();
    }
  }

  const checkCaps = (e: KeyboardEvent) => setCaps(e.getModifierState('CapsLock'));

  function pakaiDemo(d: (typeof DEMO)[number]) {
    setUsername(d.u);
    setPassword(d.p);
    setError('');
    submitWrap.current?.querySelector('button')?.focus();
  }

  return (
    <div ref={root} className="grid min-h-dvh bg-ink font-site text-cream selection:bg-neon selection:text-ink lg:grid-cols-[1.1fr_1fr]">
      {/* Panel kiri: tipografi besar + bentuk 3D (disembunyikan di layar kecil) */}
      <aside aria-hidden className="relative hidden overflow-hidden border-r border-hair lg:block">
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute top-[12%] right-[-12%]"><div data-shape><Pill3D data-float className="h-[16vw] w-[34vw] -rotate-[24deg]" /></div></div>
          <div className="absolute right-[18%] bottom-[22%]"><div data-shape><Liquid3D data-float className="size-[12vw]" /></div></div>
          <div className="absolute bottom-[34%] left-[10%]"><div data-shape><Orb3D data-float className="size-[5vw]" /></div></div>
        </div>
        <div className="relative flex h-full flex-col justify-between p-12">
          <Wordmark />
          <p className="font-site text-[clamp(5rem,13vw,11rem)] leading-[0.9] font-semibold tracking-[-0.02em] text-cream">
            <span className="block overflow-hidden pr-[0.05em] pb-[0.1em]">
              {[...'Masuk.'].map((c, i) => <span key={i} className="lg-char inline-block">{c}</span>)}
            </span>
          </p>
          <div>
            <Eyebrow className="mb-4 text-chalk">LaporJalan</Eyebrow>
            <p data-tagline className="min-h-[2.8em] max-w-[18ch] font-site text-[34px] leading-[1.2] font-semibold tracking-[-0.01em] text-cream">{TAGLINES[tagline]}</p>
          </div>
        </div>
      </aside>

      {/* Panel kanan: formulir */}
      <main className="flex flex-col px-5 py-6 md:px-10">
        <div data-form-item className="flex items-center justify-between">
          <button type="button" onClick={onBack} className="inline-flex items-center gap-2 rounded-full py-2 pr-4 font-site text-[16px] text-cream transition-opacity hover:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cream">
            <ArrowLeft className="size-4" aria-hidden />
            Beranda
          </button>
          <Wordmark className="lg:hidden" />
        </div>

        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <div ref={card}>
            <h1 data-form-item className="font-site text-[clamp(2.4rem,5vw,2.75rem)] leading-[1.15] font-semibold tracking-[-0.01em] text-cream">Masuk ke akun</h1>
            <p data-form-item className="mt-3 font-site text-[19px] leading-[1.38] text-chalk">Pantau dan laporkan jalan rusak di Kota Malang. Akun dibuat oleh admin Dinas PU.</p>

            <form onSubmit={submit} noValidate autoComplete="on" className="mt-9 grid gap-5" aria-describedby={error ? 'galat-masuk' : undefined}>
              <div data-form-item className="grid gap-2">
                <label htmlFor="username" className="font-site text-[16px] text-cream">Username</label>
                <input
                  ref={userInput}
                  id="username"
                  name="username"
                  required
                  maxLength={64}
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="mis. warga_a"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  aria-invalid={error ? true : undefined}
                  className={FIELD}
                />
              </div>

              <div data-form-item className="grid gap-2">
                <label htmlFor="password" className="font-site text-[16px] text-cream">Password</label>
                <div className="relative">
                  <input
                    id="password"
                    name="password"
                    type={reveal ? 'text' : 'password'}
                    required
                    maxLength={200}
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyUp={checkCaps}
                    onKeyDown={checkCaps}
                    onBlur={() => setCaps(false)}
                    aria-invalid={error ? true : undefined}
                    className={`${FIELD} pr-14`}
                  />
                  <button
                    type="button"
                    aria-label={reveal ? 'Sembunyikan password' : 'Tampilkan password'}
                    aria-pressed={reveal}
                    onClick={() => setReveal((v) => !v)}
                    className="absolute top-1/2 right-2 grid size-10 -translate-y-1/2 place-items-center rounded-full text-chalk transition-colors hover:text-cream focus-visible:outline-2 focus-visible:outline-cream"
                  >
                    {reveal ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
                  </button>
                </div>
                {caps && (
                  <p role="status" className="flex items-center gap-2 font-site text-[14px] text-orangey">
                    <TriangleAlert className="size-4" aria-hidden /> Caps Lock sedang aktif
                  </p>
                )}
              </div>

              {error && (
                <div id="galat-masuk" role="alert" className="flex items-start gap-3 rounded-lg border border-orangey/60 px-4 py-3 font-site text-[16px] leading-[1.35] text-orangey">
                  <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
                  <span>{error}</span>
                </div>
              )}

              <div data-form-item ref={submitWrap}>
                <CtaButton type="submit" disabled={busy} aria-busy={busy} className="w-full disabled:opacity-70">
                  {busy ? (<><span aria-hidden className="size-4 animate-spin rounded-full border-2 border-cream border-t-transparent" />Masuk…</>) : 'Masuk'}
                </CtaButton>
              </div>
            </form>

            <div data-form-item className="mt-10 border-t border-hair pt-6">
              <Eyebrow className="mb-4 text-chalk">akun demo (data fiktif)</Eyebrow>
              <div className="flex flex-wrap gap-2">
                {DEMO.map((d) => (
                  <Pill key={d.u} className="px-4 py-2.5 text-[15px] font-normal text-lilac" style={{ borderColor: '#9d95ff' }} onClick={() => pakaiDemo(d)}>
                    {d.label}
                  </Pill>
                ))}
              </div>
              <p className="mt-4 font-site text-[14px] leading-[1.4] text-chalk">Klik untuk mengisi kolom, lalu tekan Masuk.</p>
              <dl className="mt-3 grid gap-1 font-site text-[13px] leading-[1.45] text-chalk/90">
                <div>
                  <dt className="inline font-semibold text-cream">Petugas A: </dt>
                  <dd className="inline">Klojen, Kauman, Oro-oro Dowo, Rampal Celaket, Sukoharjo, Dinoyo, Sumbersari, Blimbing.</dd>
                </div>
                <div>
                  <dt className="inline font-semibold text-cream">Petugas B: </dt>
                  <dd className="inline">Sukun, Bandungrejosari, Kotalama, Sawojajar.</dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
