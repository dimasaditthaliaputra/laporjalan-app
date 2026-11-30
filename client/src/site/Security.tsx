import { useRef } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { gsap, MOTION_OK, useGSAP } from './gsap';
import { Eyebrow, Hairline, Section } from './parts';

const ROWS = [
  ['Validasi di server', 'Semua input diperiksa di server. Browser hanya membantu, bukan penjaga.'],
  ['RLS tanpa policy', 'Database Supabase menolak semua akses publik. Hanya server yang bisa masuk.'],
  ['EXIF dan GPS dibuang', 'Lokasi dan data perangkat di dalam foto tidak pernah tersimpan.'],
  ['Nama acak dan SHA-256', 'Foto tersimpan dengan nama acak, dan hash-nya diverifikasi setiap kali disajikan.'],
  ['Log yang tidak bisa diubah', 'Riwayat pengerjaan dan jejak audit dilindungi trigger database.'],
  ['Hak akses berlapis', 'Dicek di kebijakan terpusat, lalu diulang di fungsi database.'],
];

export function Security() {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      gsap.from('[data-row]', { y: 36, opacity: 0, duration: 0.8, stagger: 0.09, ease: 'power3.out', scrollTrigger: { trigger: root.current, start: 'top 78%', once: true } });
    });
    return () => mm.revert();
  }, { scope: root });

  return (
    <Section id="keamanan" className="scroll-mt-20">
      <Eyebrow className="mb-8">Keamanan</Eyebrow>
      <h2 className="mb-12 max-w-[16ch] font-site text-[clamp(2.6rem,6vw,4.1rem)] leading-[1.1] font-semibold tracking-[-0.01em] text-cream">Dibuat dengan keamanan di pikiran.</h2>
      <div ref={root}>
        <Hairline />
        {ROWS.map(([judul, isi], i) => (
          <div key={judul} data-row>
            <div className="group grid items-baseline gap-2 py-7 transition-[padding] duration-300 hover:pl-3 md:grid-cols-[4rem_1fr_1.2fr_auto] md:gap-6">
              <span className="font-site text-[16px] text-chalk">{String(i + 1).padStart(2, '0')}</span>
              <h3 className="font-site text-[clamp(1.5rem,2.6vw,2.1rem)] leading-[1.2] font-semibold tracking-[-0.01em] text-cream transition-colors group-hover:text-neon">{judul}</h3>
              <p className="font-site text-[19px] leading-[1.38] text-chalk transition-colors group-hover:text-cream">{isi}</p>
              <ArrowUpRight aria-hidden className="hidden size-6 -translate-x-2 text-neon opacity-0 transition-all duration-300 group-hover:translate-x-0 group-hover:opacity-100 md:block" />
            </div>
            <Hairline />
          </div>
        ))}
      </div>
    </Section>
  );
}
