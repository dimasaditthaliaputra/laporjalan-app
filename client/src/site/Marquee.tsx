import { useRef } from 'react';
import { gsap, MOTION_OK, ScrollTrigger, useGSAP } from './gsap';

const KELURAHAN = ['Klojen', 'Kauman', 'Oro-oro Dowo', 'Rampal Celaket', 'Sukoharjo', 'Sumbersari', 'Dinoyo', 'Blimbing', 'Sukun', 'Bandungrejosari', 'Kotalama', 'Sawojajar'];
const HUES = ['text-azure', 'text-blush', 'text-orangey', 'text-lilac'];

// Pita kelurahan yang berjalan terus; kecepatannya ikut berubah saat halaman digulir dan melambat saat disorot.
export function Marquee() {
  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLUListElement>(null);

  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      const loop = gsap.to(track.current, { xPercent: -50, duration: 45, ease: 'none', repeat: -1 });
      const st = ScrollTrigger.create({
        onUpdate: (self) => {
          const kecepatan = Math.min(Math.abs(self.getVelocity()) / 350, 7);
          const arah = self.direction === 1 ? 1 : -1;
          gsap.timeline()
            .to(loop, { timeScale: arah * (1 + kecepatan), duration: 0.2, overwrite: true })
            .to(loop, { timeScale: arah, duration: 1.2 });
        },
      });
      const el = root.current!;
      const slow = () => gsap.to(loop, { timeScale: 0.15, duration: 0.5, overwrite: true });
      const fast = () => gsap.to(loop, { timeScale: 1, duration: 0.8, overwrite: true });
      el.addEventListener('pointerenter', slow);
      el.addEventListener('pointerleave', fast);
      return () => { st.kill(); el.removeEventListener('pointerenter', slow); el.removeEventListener('pointerleave', fast); };
    });
    return () => mm.revert();
  }, { scope: root });

  const items = [...KELURAHAN, ...KELURAHAN];
  return (
    <div ref={root} className="overflow-hidden border-y border-hair py-6 md:py-8" role="region" aria-label="Kelurahan di Kota Malang yang dapat dilaporkan">
      <p className="sr-only">Kelurahan: {KELURAHAN.join(', ')}.</p>
      <ul ref={track} aria-hidden className="flex w-max items-center whitespace-nowrap">
        {items.map((k, i) => (
          <li key={i} className="flex items-center">
            <span className={`font-site text-[clamp(2rem,5vw,4.4rem)] leading-none font-semibold tracking-[-0.02em] ${HUES[i % HUES.length]}`}>{k}</span>
            <span className="mx-6 text-hair md:mx-10" aria-hidden>✦</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
