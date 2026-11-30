import { useRef } from 'react';
import { ArrowDown } from 'lucide-react';
import { gsap, MOTION_OK, useGSAP } from './gsap';
import { Dome3D, Liquid3D, Orb3D, Pill3D } from './Blobs';
import { CtaButton, Eyebrow, Pill } from './parts';
import { scrollToId } from './Nav';

const LINES = ['Jalan rusak,', 'terlacak.'];

export function Hero({ onStart }: { onStart: () => void }) {
  const root = useRef<HTMLElement>(null);

  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      // Masuk: huruf headline naik dari balik topeng baris, bentuk 3D memantul, sisanya memudar masuk.
      gsap.timeline({ defaults: { ease: 'power4.out' } })
        .from('.hero-char', { yPercent: 118, rotate: 5, duration: 1.15, stagger: 0.035 })
        .from('[data-shape]', { scale: 0.4, opacity: 0, duration: 1.5, stagger: 0.12, ease: 'elastic.out(1, 0.75)' }, 0.15)
        .from('.hero-fade', { y: 26, opacity: 0, duration: 0.9, stagger: 0.1 }, 0.75);

      // Melayang pelan + bentuk cair berubah-ubah.
      gsap.utils.toArray<HTMLElement>('[data-float]').forEach((el, i) => {
        gsap.to(el, { y: i % 2 ? -20 : 20, rotate: `+=${i % 2 ? 5 : -5}`, duration: 3.2 + i * 0.7, ease: 'sine.inOut', repeat: -1, yoyo: true });
      });
      gsap.to('[data-morph]', { borderRadius: '42% 58% 46% 54% / 55% 42% 58% 45%', duration: 4.5, ease: 'sine.inOut', repeat: -1, yoyo: true });

      // Parallax mengikuti pointer: tiap lapisan bergerak sesuai kedalamannya.
      const layers = gsap.utils.toArray<HTMLElement>('[data-depth]').map((el) => ({
        depth: Number(el.dataset.depth),
        x: gsap.quickTo(el, 'x', { duration: 0.9, ease: 'power3' }),
        y: gsap.quickTo(el, 'y', { duration: 0.9, ease: 'power3' }),
      }));
      const onMove = (e: PointerEvent) => {
        const nx = e.clientX / innerWidth - 0.5;
        const ny = e.clientY / innerHeight - 0.5;
        for (const l of layers) { l.x(nx * l.depth * 900); l.y(ny * l.depth * 900); }
      };
      addEventListener('pointermove', onMove);
      return () => removeEventListener('pointermove', onMove);
    });
    return () => mm.revert();
  }, { scope: root });

  return (
    <section ref={root} aria-labelledby="judul" className="relative flex min-h-[calc(100svh-108px)] flex-col justify-between overflow-hidden pt-10 pb-10 md:pt-16">
      {/* Bentuk 3D menimpa tepi huruf, bukan duduk di samping (DESIGN.md). */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div data-depth="0.05" className="absolute top-[8%] right-[-6%] md:right-[2%]">
          <div data-shape><Pill3D data-float className="h-[22vw] min-h-[120px] w-[46vw] max-w-[640px] min-w-[240px] -rotate-[24deg] opacity-95" /></div>
        </div>
        <div data-depth="0.09" className="absolute right-[8%] bottom-[30%] md:right-[22%] md:bottom-[24%]">
          <div data-shape><Dome3D data-float className="h-[13vw] min-h-[70px] w-[26vw] max-w-[360px] min-w-[140px] rotate-[14deg]" /></div>
        </div>
        <div data-depth="0.12" className="absolute top-[40%] left-[48%] md:left-[56%]">
          <div data-shape><Liquid3D data-float className="size-[16vw] max-h-[240px] max-w-[240px] min-h-[90px] min-w-[90px]" /></div>
        </div>
        <div data-depth="0.16" className="absolute bottom-[18%] left-[6%]">
          <div data-shape><Orb3D data-float className="size-[7vw] max-h-[96px] max-w-[96px] min-h-[44px] min-w-[44px]" /></div>
        </div>
      </div>

      <h1
        id="judul"
        aria-label={LINES.join(' ')}
        className="relative z-10 font-site text-[clamp(3.25rem,14.2vw,14rem)] leading-[0.9] font-semibold tracking-[-0.02em] text-cream"
      >
        {LINES.map((line, i) => (
          <span key={line} aria-hidden className="block overflow-hidden pr-[0.05em] pb-[0.1em] pl-5 md:pl-8">
            <span className={i === 1 ? 'inline-block bg-[linear-gradient(114.41deg,#0ae448_20.74%,#abff84_65.5%)] bg-clip-text text-transparent' : 'inline-block'}>
              {[...line].map((c, j) => (
                <span key={j} className="hero-char inline-block will-change-transform">{c === ' ' ? '\u00A0' : c}</span>
              ))}
            </span>
          </span>
        ))}
      </h1>

      <div className="relative z-10 mt-14 flex flex-col gap-10 px-5 md:flex-row md:items-end md:justify-between md:px-8">
        <div className="max-w-xl">
          <Eyebrow className="hero-fade mb-5">Pelaporan jalan rusak · Kota Malang</Eyebrow>
          <p className="hero-fade font-site text-[23px] leading-[1.38] tracking-[-0.01em] text-cream">
            Satu peta untuk semua laporan warga. Tandai titiknya, lampirkan bukti, dan pantau sampai petugas menyelesaikannya, lengkap dengan foto sebelum dan sesudah.
          </p>
          <div className="hero-fade mt-8 flex flex-wrap items-center gap-3">
            <CtaButton onClick={onStart}>Mulai melapor</CtaButton>
            <Pill onClick={() => scrollToId('cara-kerja')}>Lihat cara kerja</Pill>
          </div>
        </div>
        <button
          type="button"
          onClick={() => scrollToId('kenapa')}
          className="hero-fade hidden items-center gap-3 font-site text-[16px] text-chalk transition-colors hover:text-cream focus-visible:outline-2 focus-visible:outline-cream md:flex"
        >
          Gulir
          <span className="grid size-11 place-items-center rounded-full border border-hair"><ArrowDown className="size-4 animate-bounce" aria-hidden /></span>
        </button>
      </div>
    </section>
  );
}
