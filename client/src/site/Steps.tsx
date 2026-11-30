import { useRef } from 'react';
import { gsap, MOTION_OK, useGSAP } from './gsap';
import { Eyebrow, Section } from './parts';

const STEPS = [
  { n: '01', title: 'Warga menandai dan melapor', body: 'Klik titik di peta, pilih kelurahan dan tingkat keparahan, tulis deskripsi, lalu lampirkan foto bukti.' },
  { n: '02', title: 'Server memeriksa', body: 'Validasi, kuota 3 laporan per hari, dan pembuangan metadata foto. Yang tidak valid ditolak dengan pesan yang jelas.' },
  { n: '03', title: 'Petugas mengerjakan', body: 'Petugas mengunggah foto sebelum, mengubah status menjadi Diproses, dan menulis catatan pengerjaan.' },
  { n: '04', title: 'Selesai, dengan bukti', body: 'Foto sesudah diunggah, status menjadi Selesai, dan seluruh jejaknya tersimpan di log yang tidak bisa diubah.' },
];

export function Steps() {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      const steps = gsap.utils.toArray<HTMLElement>('[data-step]');
      gsap.set(steps, { opacity: 0.28 });
      // Garis penuntun terisi mengikuti gulir.
      gsap.fromTo('[data-line-fill]', { scaleY: 0 }, {
        scaleY: 1, ease: 'none', transformOrigin: 'top',
        scrollTrigger: { trigger: '[data-steps]', start: 'top 60%', end: 'bottom 60%', scrub: 0.5 },
      });
      steps.forEach((el, idx) => {
        const num = el.querySelector('[data-num]');
        const terakhir = idx === steps.length - 1;
        gsap.timeline({
          scrollTrigger: {
            trigger: el, start: 'top 62%', end: 'bottom 62%',
            onToggle: (self) => {
              // Langkah terakhir tetap menyala setelah dilewati (progress 1), supaya akhir alur tidak padam.
              const on = self.isActive || (terakhir && self.progress === 1);
              gsap.to(el, { opacity: on ? 1 : 0.28, duration: 0.5, overwrite: 'auto' });
              gsap.to(num, { color: on ? '#0ae448' : 'rgba(10,228,72,0)', x: on ? 8 : 0, duration: 0.5, overwrite: 'auto' });
            },
          },
        });
      });
    });
    return () => mm.revert();
  }, { scope: root });

  return (
    <Section id="cara-kerja" className="scroll-mt-20">
      <div ref={root} className="grid gap-12 lg:grid-cols-[1fr_1.4fr] lg:gap-20">
        <div className="lg:sticky lg:top-32 lg:self-start">
          <Eyebrow className="mb-6">Cara kerja</Eyebrow>
          <h2 className="font-site text-[clamp(2.6rem,6vw,4.1rem)] leading-[1.1] font-semibold tracking-[-0.01em] text-cream">Empat langkah, satu jejak.</h2>
          <p className="mt-6 max-w-[32ch] font-site text-[23px] leading-[1.38] tracking-[-0.01em] text-cream">Dari titik di peta sampai jalan yang kembali mulus, tidak ada yang hilang di antaranya.</p>
        </div>

        {/* Tanpa gap: jarak antar-langkah berupa padding agar rentang pemicu menyambung dan selalu ada satu langkah aktif. */}
        <ol data-steps className="relative grid pl-8 md:pl-12">
          <div aria-hidden className="absolute top-2 bottom-2 left-0 w-px bg-hair"><div data-line-fill className="size-full bg-[linear-gradient(180deg,#0ae448,#abff84)]" /></div>
          {STEPS.map((s) => (
            <li key={s.n} data-step className="grid gap-3 pb-16 last:pb-0 md:grid-cols-[auto_1fr] md:gap-8 md:pb-24 md:last:pb-0">
              <span data-num aria-hidden className="font-site text-[clamp(3.5rem,8vw,6.3rem)] leading-[0.9] font-semibold tracking-[-0.02em] text-transparent [-webkit-text-stroke:1px_#7c7c6f]">{s.n}</span>
              <div>
                <h3 className="font-site text-[clamp(1.6rem,3vw,2.1rem)] leading-[1.2] font-semibold tracking-[-0.01em] text-cream"><span className="sr-only">Langkah {s.n}: </span>{s.title}</h3>
                <p className="mt-3 max-w-[40ch] font-site text-[19px] leading-[1.38] text-cream">{s.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </Section>
  );
}
