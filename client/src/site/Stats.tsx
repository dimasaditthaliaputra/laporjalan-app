import { useRef } from 'react';
import { gsap, MOTION_OK, useGSAP } from './gsap';
import { Section } from './parts';

const STATS = [
  { n: 12, label: 'kelurahan di Kota Malang siap dilaporkan' },
  { n: 3, label: 'laporan maksimal per warga setiap hari' },
  { n: 3, label: 'foto bukti yang bisa dilampirkan per laporan' },
  { n: 256, label: 'bit hash SHA-256 menjaga keaslian tiap foto' },
];

export function Stats() {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      gsap.utils.toArray<HTMLElement>('[data-count]').forEach((el) => {
        const target = Number(el.dataset.count);
        const o = { v: 0 };
        el.textContent = '0';
        gsap.to(o, {
          v: target, duration: 1.8, ease: 'power3.out', onUpdate: () => { el.textContent = String(Math.round(o.v)); },
          scrollTrigger: { trigger: el, start: 'top 88%', once: true },
        });
      });
      gsap.from('[data-stat]', { y: 40, opacity: 0, duration: 0.9, stagger: 0.12, ease: 'power3.out', scrollTrigger: { trigger: root.current, start: 'top 85%', once: true } });
    });
    return () => mm.revert();
  }, { scope: root });

  return (
    <Section className="py-10 md:py-16">
      <div ref={root} className="grid grid-cols-2 border-y border-hair lg:grid-cols-4">
        {STATS.map((s, i) => (
          <div key={s.label} data-stat className={`p-6 md:p-8 ${i % 2 === 1 ? 'border-l border-hair' : ''} ${i > 1 ? 'border-t border-hair lg:border-t-0' : ''} ${i === 2 ? 'lg:border-l' : ''}`}>
            <div className="font-site text-[clamp(3.4rem,8vw,6.3rem)] leading-none font-semibold tracking-[-0.02em] text-cream">
              <span data-count={s.n}>{s.n}</span>
            </div>
            <p className="mt-4 max-w-[16ch] font-site text-[16px] leading-[1.3] text-chalk">{s.label}</p>
          </div>
        ))}
      </div>
    </Section>
  );
}
