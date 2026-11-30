import { useRef } from 'react';
import { gsap, MOTION_OK, useGSAP } from './gsap';
import { Dome3D, Liquid3D, Orb3D } from './Blobs';
import { CtaButton, Eyebrow, Pill } from './parts';

export function FinalCta({ onStart }: { onStart: () => void }) {
  const root = useRef<HTMLElement>(null);
  const magnet = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      gsap.from('[data-cta-line]', { yPercent: 110, duration: 1.1, stagger: 0.12, ease: 'power4.out', scrollTrigger: { trigger: root.current, start: 'top 70%', once: true } });
      gsap.to('[data-cta-shape]', { y: 'random(-26, 26)', rotate: 'random(-8, 8)', duration: 'random(3, 5)', ease: 'sine.inOut', repeat: -1, yoyo: true, stagger: 0.4 });

      // Tombol "magnetik": sedikit tertarik ke arah pointer saat didekati.
      const el = magnet.current!;
      const x = gsap.quickTo(el, 'x', { duration: 0.5, ease: 'power3' });
      const y = gsap.quickTo(el, 'y', { duration: 0.5, ease: 'power3' });
      const move = (e: PointerEvent) => {
        const r = el.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        if (Math.hypot(dx, dy) < 220) { x(dx * 0.28); y(dy * 0.28); } else { x(0); y(0); }
      };
      addEventListener('pointermove', move);
      return () => removeEventListener('pointermove', move);
    });
    return () => mm.revert();
  }, { scope: root });

  return (
    <section ref={root} aria-labelledby="judul-akhir" className="relative overflow-hidden border-t border-hair py-24 md:py-40">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <Dome3D data-cta-shape className="absolute -right-[4%] bottom-[8%] h-[14vw] min-h-[80px] w-[28vw] min-w-[160px] rotate-[-12deg] opacity-90" />
        <Liquid3D data-cta-shape className="absolute top-[10%] right-[18%] size-[12vw] min-h-[70px] min-w-[70px] opacity-90" />
        <Orb3D data-cta-shape className="absolute bottom-[18%] left-[4%] size-[6vw] min-h-[36px] min-w-[36px]" />
      </div>
      <div className="relative mx-auto max-w-[1280px] px-5 md:px-8">
        <Eyebrow className="mb-8">Mulai sekarang</Eyebrow>
        <h2 id="judul-akhir" className="font-site text-[clamp(3rem,10.4vw,10rem)] leading-[0.92] font-semibold tracking-[-0.02em] text-cream">
          <span className="block overflow-hidden pb-[0.08em]"><span data-cta-line className="block">Mulai dari</span></span>
          <span className="block overflow-hidden pb-[0.08em]"><span data-cta-line className="block bg-[linear-gradient(114.41deg,#0ae448_20.74%,#abff84_65.5%)] bg-clip-text text-transparent">satu laporan.</span></span>
        </h2>
        <div className="mt-12 flex flex-wrap items-center gap-4">
          <div ref={magnet}><CtaButton onClick={onStart}>Mulai melapor</CtaButton></div>
          <Pill onClick={onStart}>Masuk ke akun</Pill>
        </div>
      </div>
    </section>
  );
}
