import { useEffect, useRef, useState, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { Check, Minus } from 'lucide-react';
import { gsap, MOTION_OK, reducedMotion, useGSAP } from './gsap';
import { Wash } from './Blobs';
import { Eyebrow, Hairline, Pill, Section } from './parts';

// ---------- kerangka satu blok fitur: ilustrasi di kiri, label berwarna + subjudul + isi + tombol di kanan ----------

interface BlockProps {
  id: string;
  hue: string; // kelas warna disiplin
  label: string;
  title: string;
  body: string;
  cta: string;
  onTry: () => void;
  wash: [string, string];
  children: ReactNode;
}

function Block({ id, hue, label, title, body, cta, onTry, wash, children }: BlockProps) {
  return (
    <article id={id} data-block className="scroll-mt-24 py-14 md:py-20">
      <div className="grid items-center gap-10 md:grid-cols-2 md:gap-16">
        <div data-visual className="relative mx-auto aspect-square w-full max-w-[480px]">
          <Wash from={wash[0]} to={wash[1]} />
          <div className="absolute inset-x-[6%] top-1/2 -translate-y-1/2">{children}</div>
        </div>
        <div>
          <p data-line className={`font-site text-[24px] leading-none font-normal ${hue}`}>{label}</p>
          <h3 data-line className="mt-4 font-site text-[clamp(2rem,4vw,2.75rem)] leading-[1.2] font-semibold tracking-[-0.01em] text-cream">{title}</h3>
          <p data-line className="mt-5 max-w-[34ch] font-site text-[23px] leading-[1.38] tracking-[-0.01em] text-cream">{body}</p>
          <Pill data-line className="mt-8" onClick={onTry}>{cta}</Pill>
        </div>
      </div>
    </article>
  );
}

const CARD = 'rounded-lg bg-ink p-4 md:p-5';

// ---------- 1. Peta ----------

const PINS = [
  { x: 92, y: 108, k: 'Klojen' }, { x: 262, y: 84, k: 'Blimbing' }, { x: 176, y: 196, k: 'Sukun' },
  { x: 312, y: 232, k: 'Sawojajar' }, { x: 78, y: 286, k: 'Dinoyo' }, { x: 214, y: 322, k: 'Kotalama' },
];
const STATUS = ['Baru', 'Diproses', 'Selesai'] as const;
const FILL = { Baru: '#fffce1', Diproses: '#ff8709', Selesai: '#0ae448' };

function MapWidget() {
  const [tick, setTick] = useState(0);
  const [active, setActive] = useState(0);
  useEffect(() => {
    if (reducedMotion()) return;
    const t = setInterval(() => setTick((n) => n + 1), 1800);
    return () => clearInterval(t);
  }, []);
  const status = (i: number) => STATUS[(tick + i) % 3];

  return (
    <div className={CARD}>
      <svg viewBox="0 0 400 360" role="img" aria-label="Peta ilustrasi dengan enam titik laporan yang berganti status" className="aspect-[400/360] w-full">
        <g fill="none" stroke="#42433d" strokeWidth="2">
          <path d="M0 70 C120 90 220 40 400 80" /><path d="M0 170 C100 150 240 200 400 150" /><path d="M0 270 C140 300 260 240 400 280" />
          <path d="M70 0 C90 120 60 220 100 360" /><path d="M190 0 C170 110 220 230 180 360" /><path d="M300 0 C320 100 280 240 330 360" />
        </g>
        <path d="M0 220 C90 190 150 260 240 230 S360 200 400 210" fill="none" stroke="#00bae2" strokeOpacity=".35" strokeWidth="14" strokeLinecap="round" />
        {PINS.map((p, i) => (
          <g
            key={p.k}
            data-pin
            tabIndex={0}
            role="button"
            aria-label={`${p.k}, status ${status(i)}`}
            onPointerEnter={() => setActive(i)}
            onFocus={() => setActive(i)}
            onClick={() => setActive(i)}
            className="cursor-pointer outline-none focus-visible:[&>circle:last-of-type]:stroke-cream"
            style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
          >
            <circle cx={p.x} cy={p.y} r="22" fill={FILL[status(i)]} opacity=".18" className="motion-safe:animate-ping" style={{ transformBox: 'fill-box', transformOrigin: 'center' }} />
            <circle cx={p.x} cy={p.y} r={active === i ? 13 : 10} fill={FILL[status(i)]} stroke="#0e100f" strokeWidth="3" style={{ transition: 'fill .6s, r .2s' }} />
          </g>
        ))}
      </svg>
      <p aria-live="polite" className="mt-3 flex items-center justify-between gap-3 rounded-full border border-hair px-4 py-2.5 font-site text-[14px] leading-none text-cream">
        <span>#{active + 1} · {PINS[active].k}</span>
        <span className="flex items-center gap-2"><i className="size-2.5 rounded-full" style={{ background: FILL[status(active)] }} />{status(active)}</span>
      </p>
    </div>
  );
}

// ---------- 2. Bukti: geser untuk membandingkan sebelum/sesudah ----------

function BeforeAfter() {
  const box = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const pos = useRef(50);
  const dragging = useRef(false);
  const touched = useRef(false);

  const set = (v: number) => {
    const p = Math.max(0, Math.min(100, v));
    pos.current = p;
    box.current?.style.setProperty('--pos', `${p}%`);
    knob.current?.setAttribute('aria-valuenow', String(Math.round(p)));
  };

  // Demo otomatis satu kali saat terlihat, berhenti begitu pengguna menyentuhnya.
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      const o = { v: 50 };
      gsap.timeline({ scrollTrigger: { trigger: box.current, start: 'top 75%', once: true }, onUpdate: () => { if (!touched.current) set(o.v); } })
        .to(o, { v: 12, duration: 1.1, ease: 'power2.inOut' })
        .to(o, { v: 88, duration: 1.6, ease: 'power2.inOut' })
        .to(o, { v: 50, duration: 1, ease: 'power2.inOut' });
    });
    return () => mm.revert();
  }, { scope: box });

  const fromPointer = (e: RPointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    touched.current = true;
    set(((e.clientX - r.left) / r.width) * 100);
  };
  const onKey = (e: RKeyboardEvent) => {
    const step = e.shiftKey ? 15 : 5;
    if (e.key === 'ArrowLeft') { touched.current = true; set(pos.current - step); e.preventDefault(); }
    if (e.key === 'ArrowRight') { touched.current = true; set(pos.current + step); e.preventDefault(); }
    if (e.key === 'Home') { set(0); e.preventDefault(); }
    if (e.key === 'End') { set(100); e.preventDefault(); }
  };

  return (
    <div className={CARD}>
      <div
        ref={box}
        style={{ '--pos': '50%' } as React.CSSProperties}
        onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); fromPointer(e); }}
        onPointerMove={(e) => { if (dragging.current) fromPointer(e); }}
        onPointerUp={() => { dragging.current = false; }}
        className="relative aspect-[4/3] w-full cursor-ew-resize touch-pan-y overflow-hidden rounded-md select-none"
      >
        {/* sesudah: aspal mulus dengan marka */}
        <div className="absolute inset-0" style={{ background: 'repeating-linear-gradient(90deg, transparent 0 34px, rgb(255 252 225 / .9) 34px 62px) center / 100% 5px no-repeat, linear-gradient(#2c2e2d, #202221)' }} />
        {/* sebelum: lubang di aspal, dipotong sesuai posisi geser */}
        <div className="absolute inset-0" style={{ clipPath: 'inset(0 calc(100% - var(--pos)) 0 0)' }}>
          <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse 26% 20% at 50% 54%, #1a0f08 0 58%, #6b4528 62% 78%, transparent 80%), radial-gradient(ellipse 40% 30% at 50% 54%, rgb(0 0 0 / .35), transparent 70%), linear-gradient(#3a3c3b, #2c2e2d)' }} />
          <svg className="absolute inset-0 size-full" viewBox="0 0 400 300" fill="none" stroke="#151616" strokeWidth="2.5" strokeLinecap="round" aria-hidden>
            <path d="M200 160 L120 90 L84 96" /><path d="M214 150 L292 74" /><path d="M186 176 L96 230 L60 222" /><path d="M222 178 L300 238" />
          </svg>
        </div>
        <span className="absolute top-2 left-2 rounded-full bg-ink/80 px-3 py-1 font-site text-[13px] text-cream">Sebelum</span>
        <span className="absolute top-2 right-2 rounded-full bg-ink/80 px-3 py-1 font-site text-[13px] text-cream">Sesudah</span>
        {/* pegangan */}
        <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-cream" style={{ left: 'var(--pos)' }} />
        <div
          ref={knob}
          role="slider"
          tabIndex={0}
          aria-label="Bandingkan foto sebelum dan sesudah perbaikan"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={50}
          onKeyDown={onKey}
          className="absolute top-1/2 grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-cream bg-ink text-cream outline-none focus-visible:ring-2 focus-visible:ring-cream"
          style={{ left: 'var(--pos)' }}
        >
          <span aria-hidden className="font-site text-[15px] leading-none">⇆</span>
        </div>
      </div>
      <p className="mt-3 font-site text-[14px] leading-[1.4] text-chalk">Geser untuk membandingkan. Metadata lokasi (EXIF) foto dibuang saat diunggah.</p>
    </div>
  );
}

// ---------- 3. Progres: status + log yang bertambah ----------

const LOG = [
  { stage: 0, t: '09.12', text: 'Laporan dibuat' },
  { stage: 1, t: '13.40', text: 'Foto sebelum diunggah' },
  { stage: 1, t: '13.41', text: 'Status: Baru → Diproses' },
  { stage: 2, t: '16.05', text: 'Foto sesudah diunggah' },
  { stage: 2, t: '16.06', text: 'Status: Diproses → Selesai' },
];

function ProgressWidget() {
  const [stage, setStage] = useState(0);
  const manual = useRef(false);
  useEffect(() => {
    if (reducedMotion()) { setStage(2); return; }
    const t = setInterval(() => { if (!manual.current) setStage((s) => (s + 1) % 3); }, 2400);
    return () => clearInterval(t);
  }, []);
  const hue = ['#fffce1', '#ff8709', '#0ae448'][stage];

  return (
    <div className={CARD}>
      <div className="flex items-center justify-between gap-3">
        <p className="font-site text-[16px] font-semibold text-cream">Laporan #4 · Kotalama</p>
        <span className="rounded-full border px-3 py-1 font-site text-[13px] leading-none transition-colors duration-500" style={{ borderColor: hue, color: hue }}>{STATUS[stage]}</span>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-1.5" role="group" aria-label="Pilih tahap">
        {STATUS.map((s, i) => (
          <button
            key={s}
            type="button"
            aria-pressed={stage === i}
            onClick={() => { manual.current = true; setStage(i); }}
            className="group text-left outline-none focus-visible:[&>span:first-child]:ring-2 focus-visible:[&>span:first-child]:ring-cream"
          >
            <span className="block h-1.5 overflow-hidden rounded-full bg-hair">
              <span className="block h-full rounded-full bg-orangey transition-[width] duration-700" style={{ width: i <= stage ? '100%' : '0%', background: i === 2 && stage === 2 ? '#0ae448' : undefined }} />
            </span>
            <span className={`mt-1.5 block font-site text-[13px] ${stage === i ? 'text-cream' : 'text-chalk'}`}>{s}</span>
          </button>
        ))}
      </div>
      <ol className="mt-4 grid gap-2.5 border-l border-hair pl-4" aria-label="Log pengerjaan">
        {LOG.map((l, i) => (
          <li key={i} className={`font-site text-[14px] leading-[1.3] transition-all duration-500 ${l.stage <= stage ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0'}`} aria-hidden={l.stage > stage}>
            <span className="text-chalk">{l.t} WIB · </span><span className="text-cream">{l.text}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

// ---------- 4. Akses: matriks peran ----------

const ROLES = [
  { id: 'warga', label: 'Warga', izin: [[true, 'Kirim laporan (maks 3 per hari)'], [true, 'Edit laporan sendiri saat status Baru'], [true, 'Unggah foto bukti (maks 3)'], [false, 'Ubah status laporan'], [false, 'Kelola akun']] },
  { id: 'petugas', label: 'Petugas', izin: [[true, 'Lihat semua laporan dan pelapor'], [true, 'Ubah status dan tulis catatan'], [true, 'Unggah foto sebelum dan sesudah'], [false, 'Kirim laporan'], [false, 'Kelola akun']] },
  { id: 'admin', label: 'Admin', izin: [[true, 'Kelola akun dan peran'], [true, 'Lihat jejak audit'], [true, 'Lihat laporan (hanya baca)'], [false, 'Ubah status laporan'], [false, 'Lihat foto bukti pelapor']] },
] as const;

function AccessWidget() {
  const [role, setRole] = useState(0);
  const r = ROLES[role];
  return (
    <div className={CARD}>
      <div role="tablist" aria-label="Peran" className="flex gap-2">
        {ROLES.map((x, i) => (
          <button
            key={x.id}
            role="tab"
            id={`tab-${x.id}`}
            aria-selected={role === i}
            aria-controls="izin-peran"
            type="button"
            onClick={() => setRole(i)}
            className={`rounded-full border px-4 py-2 font-site text-[15px] leading-none transition-colors outline-none focus-visible:ring-2 focus-visible:ring-cream ${role === i ? 'border-lilac text-lilac' : 'border-hair text-chalk hover:text-cream'}`}
          >
            {x.label}
          </button>
        ))}
      </div>
      <ul id="izin-peran" role="tabpanel" aria-labelledby={`tab-${r.id}`} className="mt-4 grid gap-2.5">
        {r.izin.map(([ok, text]) => (
          <li key={`${r.id}-${text}`} className={`flex items-center gap-3 font-site text-[15px] leading-[1.25] ${ok ? 'text-cream' : 'text-chalk'}`}>
            <span className={`grid size-6 shrink-0 place-items-center rounded-full border ${ok ? 'border-lilac text-lilac' : 'border-hair'}`} aria-hidden>
              {ok ? <Check className="size-3.5" /> : <Minus className="size-3.5" />}
            </span>
            <span><span className="sr-only">{ok ? 'Boleh: ' : 'Tidak boleh: '}</span>{text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------- bagian ----------

export function Features({ onTry }: { onTry: () => void }) {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      gsap.utils.toArray<HTMLElement>('[data-block]').forEach((blok) => {
        const trigger = { trigger: blok, start: 'top 72%', once: true };
        gsap.from(blok.querySelectorAll('[data-line]'), { y: 44, opacity: 0, duration: 0.9, stagger: 0.1, ease: 'power3.out', scrollTrigger: trigger });
        gsap.from(blok.querySelector('[data-visual]'), { y: 60, scale: 0.92, opacity: 0, duration: 1.1, ease: 'power3.out', scrollTrigger: trigger });
        // Latar berwarna bergerak berlawanan arah gulir (kedalaman) dan sedikit berputar.
        const wash = blok.querySelector('[data-float]');
        if (wash) gsap.fromTo(wash, { yPercent: 8, rotate: -6 }, { yPercent: -8, rotate: 6, ease: 'none', scrollTrigger: { trigger: blok, start: 'top bottom', end: 'bottom top', scrub: 0.8 } });
      });
      // Titik peta memantul masuk.
      gsap.from('[data-pin]', { scale: 0, duration: 0.7, stagger: 0.1, ease: 'back.out(2.4)', transformOrigin: 'center', scrollTrigger: { trigger: '#fitur-peta', start: 'top 70%', once: true } });
    });
    return () => mm.revert();
  }, { scope: root });

  return (
    <Section id="fitur" className="pb-0">
      <div ref={root}>
        <Eyebrow>Fitur</Eyebrow>
        <Block id="fitur-peta" hue="text-azure" label="Peta" title="Semua laporan, satu peta Kota Malang." body="Titik berwarna menunjukkan status tiap laporan, jadi warga bisa memantau jalan mana yang sudah ditandai dan sampai di mana progresnya." cta="Buka peta" onTry={onTry} wash={['#00bae2', '#9d95ff']}>
          <MapWidget />
        </Block>
        <Hairline />
        <Block id="fitur-bukti" hue="text-blush" label="Bukti" title="Bukti yang bisa dibandingkan." body="Lampirkan hingga 3 foto bukti. Setelah diperbaiki, petugas mengunggah foto sebelum dan sesudah, tinggal digeser." cta="Coba melapor" onTry={onTry} wash={['#fec5fb', '#00bae2']}>
          <BeforeAfter />
        </Block>
        <Hairline />
        <Block id="fitur-progres" hue="text-orangey" label="Progres" title="Dari Baru sampai Selesai, tercatat." body="Setiap perubahan status, catatan, dan foto masuk log pengerjaan yang tidak bisa diubah atau dihapus." cta="Lihat progres" onTry={onTry} wash={['#ff8709', '#ffd34d']}>
          <ProgressWidget />
        </Block>
        <Hairline />
        <Block id="fitur-akses" hue="text-lilac" label="Akses" title="Setiap peran, hanya yang perlu." body="Warga melapor, petugas mengerjakan, admin mengelola akun. Hak akses dicek di server dan di database, bukan sekadar disembunyikan di layar." cta="Masuk" onTry={onTry} wash={['#9d95ff', '#f100cb']}>
          <AccessWidget />
        </Block>
      </div>
    </Section>
  );
}
