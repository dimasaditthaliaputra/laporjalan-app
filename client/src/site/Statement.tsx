import { useRef } from 'react';
import { gsap, MOTION_OK, useGSAP } from './gsap';
import { Eyebrow, Section } from './parts';

// [kata, kelas warna opsional]. Warna mengikuti taksonomi: Peta = azure, Progres = orangey, brand = neon.
const WORDS: [string, string?][] = [
  ['Laporan', ''], ['jalan', ''], ['berlubang', ''], ['tersebar', ''], ['di', ''], ['grup', ''], ['WhatsApp.', 'text-neon'],
  ['Tak', ''], ['terlacak,', ''], ['banyak', ''], ['yang', ''], ['duplikat.', ''],
  ['LaporJalan', 'text-neon'], ['menyatukannya', ''], ['di', ''], ['satu', 'text-azure'], ['peta', 'text-azure'],
  ['dan', ''], ['mengawalnya', ''], ['sampai', 'text-orangey'], ['selesai.', 'text-orangey'],
];

// Teks besar yang "terisi" kata demi kata mengikuti gulir (scrub), gaya khas gsap.com.
export function Statement() {
  const root = useRef<HTMLElement>(null);

  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      gsap.fromTo('.st-word', { opacity: 0.16 }, {
        opacity: 1, ease: 'none', stagger: 0.15,
        scrollTrigger: { trigger: root.current, start: 'top 78%', end: 'bottom 52%', scrub: 0.6 },
      });
    });
    return () => mm.revert();
  }, { scope: root });

  return (
    <Section id="kenapa" className="scroll-mt-20">
      <section ref={root}>
        <Eyebrow className="mb-8">Kenapa LaporJalan</Eyebrow>
        <p className="font-site text-[clamp(2.2rem,6.2vw,5.6rem)] leading-[1.08] font-semibold tracking-[-0.011em] text-cream">
          {WORDS.map(([w, hue], i) => (
            <span key={i} className={`st-word inline-block pr-[0.28em] ${hue ?? ''}`}>{w}</span>
          ))}
        </p>
      </section>
    </Section>
  );
}
