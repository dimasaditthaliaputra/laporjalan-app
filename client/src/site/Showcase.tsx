import { useRef } from 'react';
import { gsap, MOTION_OK, useGSAP } from './gsap';
import { Eyebrow, Section } from './parts';

// Cuplikan layar aplikasi sungguhan (data fiktif). Gambar berada di client/public/shots.
const CARDS = [
  { src: '/shots/peta.jpg', title: 'Peta dan daftar laporan', alt: 'Tampilan peta Kota Malang dengan titik laporan berwarna dan daftar laporan di sisi kanan' },
  { src: '/shots/detail.jpg', title: 'Foto sebelum dan sesudah', alt: 'Detail laporan dengan foto sebelum dan sesudah perbaikan serta log pengerjaan' },
  { src: '/shots/admin.jpg', title: 'Pengguna dan audit', alt: 'Panel admin untuk mengelola akun dan melihat jejak audit' },
];

export function Showcase() {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      gsap.from('[data-card]', { y: 70, opacity: 0, duration: 1, stagger: 0.14, ease: 'power3.out', scrollTrigger: { trigger: root.current, start: 'top 78%', once: true } });
      // Pratinjau miring mengikuti pointer di atas kartu.
      gsap.utils.toArray<HTMLElement>('[data-card]').forEach((card) => {
        const img = card.querySelector('[data-shot]');
        const rx = gsap.quickTo(img, 'rotationX', { duration: 0.6, ease: 'power3' });
        const ry = gsap.quickTo(img, 'rotationY', { duration: 0.6, ease: 'power3' });
        gsap.set(img, { transformPerspective: 900 });
        const move = (e: PointerEvent) => {
          const r = card.getBoundingClientRect();
          ry(((e.clientX - r.left) / r.width - 0.5) * 10);
          rx(-((e.clientY - r.top) / r.height - 0.5) * 8);
        };
        const leave = () => { rx(0); ry(0); };
        card.addEventListener('pointermove', move);
        card.addEventListener('pointerleave', leave);
      });
    });
    return () => mm.revert();
  }, { scope: root });

  return (
    <Section id="cuplikan">
      <Eyebrow className="mb-8">Cuplikan aplikasi</Eyebrow>
      <h2 className="mb-12 max-w-[18ch] font-site text-[clamp(2.6rem,6vw,4.1rem)] leading-[1.1] font-semibold tracking-[-0.01em] text-cream">Yang akan Anda pakai, bukan sekadar janji.</h2>
      <div ref={root} className="grid gap-6 md:grid-cols-3">
        {CARDS.map((c) => (
          <figure key={c.src} data-card className="m-0 overflow-hidden rounded-lg bg-ink-2 p-6">
            <figcaption className="font-site text-[24px] leading-[1.2] font-semibold tracking-[-0.01em] text-cream">{c.title}</figcaption>
            <div className="mt-6 -mr-10 -mb-10 aspect-[16/11] overflow-hidden rounded-tl-lg">
              <img data-shot src={c.src} alt={c.alt} loading="lazy" decoding="async" width="1280" height="880" className="size-full object-cover object-left-top will-change-transform" />
            </div>
          </figure>
        ))}
      </div>
    </Section>
  );
}
