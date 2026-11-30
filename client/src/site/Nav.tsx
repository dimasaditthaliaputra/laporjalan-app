import { useEffect, useRef, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { gsap, MOTION_OK, ScrollTrigger, useGSAP } from './gsap';
import { CtaButton, Pill, Wordmark } from './parts';
import { reducedMotion } from './gsap';

export function scrollToId(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
}

// Tautan navigasi diberi warna disiplin yang sama dengan bagian fitur (taksonomi warna DESIGN.md).
const LINKS = [
  { id: 'fitur-peta', label: 'Peta', hue: 'text-azure' },
  { id: 'fitur-bukti', label: 'Bukti', hue: 'text-blush' },
  { id: 'fitur-progres', label: 'Progres', hue: 'text-orangey' },
  { id: 'fitur-akses', label: 'Akses', hue: 'text-lilac' },
  { id: 'cara-kerja', label: 'Cara kerja', hue: 'text-cream' },
];

export function Banner() {
  return (
    <div className="flex h-10 items-center justify-center bg-ink px-4 text-center font-site text-[14px] leading-[1.4] tracking-[-0.01em] text-cream">
      <p>
        Prototipe workshop CHAT Ekraf 2026 · seluruh data fiktif ·{' '}
        <a href="#cara-kerja" onClick={(e) => { e.preventDefault(); scrollToId('cara-kerja'); }} className="text-neon underline-offset-4 hover:underline">
          lihat cara kerjanya
        </a>
      </p>
    </div>
  );
}

export function Nav({ onLogin }: { onLogin: () => void }) {
  const bar = useRef<HTMLElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  // Bilah menjadi buram + blur setelah halaman digulir.
  useGSAP(() => {
    const st = ScrollTrigger.create({
      start: 40,
      onToggle: (self) => bar.current?.toggleAttribute('data-scrolled', self.isActive),
    });
    return () => st.kill();
  }, { scope: bar });

  // Menu layar penuh (ponsel): tautan masuk berurutan; Esc menutup.
  useGSAP(() => {
    if (!open || !menu.current) return;
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => { gsap.from('[data-menu-item]', { y: 40, opacity: 0, duration: 0.6, stagger: 0.07, ease: 'power3.out' }); });
    return () => mm.revert();
  }, { dependencies: [open], scope: menu });

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [open]);

  const go = (id: string) => { setOpen(false); setTimeout(() => scrollToId(id), 50); };

  return (
    <>
      <header
        ref={bar}
        className="group sticky top-0 z-50 border-b border-transparent bg-ink/0 transition-colors duration-300 data-[scrolled]:border-hair data-[scrolled]:bg-ink/80 data-[scrolled]:backdrop-blur-md"
      >
        <nav aria-label="Utama" className="mx-auto flex h-[68px] w-full max-w-[1280px] items-center justify-between gap-4 px-5 md:px-8">
          <a href="/" aria-label="LaporJalan, ke beranda" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' }); }}>
            <Wordmark />
          </a>

          <ul className="hidden items-center gap-1 lg:flex">
            {LINKS.map((l) => (
              <li key={l.id}>
                <a
                  href={`#${l.id}`}
                  onClick={(e) => { e.preventDefault(); scrollToId(l.id); }}
                  className={`rounded-full px-4 py-2.5 font-site text-[16px] leading-[1.15] ${l.hue} transition-opacity hover:opacity-70 focus-visible:outline-2 focus-visible:outline-cream`}
                >
                  {l.label}
                </a>
              </li>
            ))}
          </ul>

          <div className="flex items-center gap-2">
            <Pill className="hidden px-5 py-[11px] text-[16px] sm:inline-flex" onClick={onLogin}>Masuk</Pill>
            <CtaButton className="hidden sm:inline-flex [&>span]:px-5 [&>span]:py-[11px] [&>span]:text-[16px]" onClick={onLogin}>Mulai melapor</CtaButton>
            <button
              type="button"
              aria-label={open ? 'Tutup menu' : 'Buka menu'}
              aria-expanded={open}
              aria-controls="menu-ponsel"
              onClick={() => setOpen((o) => !o)}
              className="grid size-11 place-items-center rounded-full text-cream focus-visible:outline-2 focus-visible:outline-cream lg:hidden"
            >
              {open ? <X /> : <Menu />}
            </button>
          </div>
        </nav>
      </header>

      {open && (
        <div ref={menu} id="menu-ponsel" role="dialog" aria-modal="true" aria-label="Menu" className="fixed inset-0 z-40 flex flex-col justify-center gap-2 bg-ink px-6 pt-24 pb-10 lg:hidden">
          {LINKS.map((l) => (
            <a
              key={l.id}
              data-menu-item
              href={`#${l.id}`}
              onClick={(e) => { e.preventDefault(); go(l.id); }}
              className={`font-site text-[clamp(2.2rem,11vw,4rem)] leading-[1.1] font-semibold tracking-[-0.02em] ${l.hue}`}
            >
              {l.label}
            </a>
          ))}
          <div data-menu-item className="mt-6 flex flex-wrap gap-3">
            <Pill onClick={() => { setOpen(false); onLogin(); }}>Masuk</Pill>
            <CtaButton onClick={() => { setOpen(false); onLogin(); }}>Mulai melapor</CtaButton>
          </div>
        </div>
      )}
    </>
  );
}
