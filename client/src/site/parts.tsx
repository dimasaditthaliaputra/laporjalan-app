import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

// Eyebrow penanda tiap bagian: "{ Judul }" (tanda tangan visual DESIGN.md).
export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('font-site text-[17px] leading-none text-cream', className)}>{'{ '}{children}{' }'}</p>;
}

const PILL = 'inline-flex items-center justify-center gap-2 rounded-full px-6 py-[15px] font-site text-[18px] leading-[1.05] font-semibold whitespace-nowrap transition-opacity focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cream';

// Tombol pil outline krem: tidak pernah diisi warna (DESIGN.md).
export function Pill({ className, ...p }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...p} className={cn(PILL, 'border border-cream bg-transparent text-cream hover:opacity-80', className)} />;
}
export function PillLink({ className, ...p }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a {...p} className={cn(PILL, 'border border-cream bg-transparent text-cream hover:opacity-80', className)} />;
}

// CTA utama: tetap transparan, hanya stroke gradien hijau 1,5px (satu-satunya kontrol berwarna).
export function CtaButton({ className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...p}
      className={cn('group inline-flex rounded-full bg-[linear-gradient(114.41deg,#0ae448_20.74%,#abff84_65.5%)] p-[1.5px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cream', className)}
    >
      <span className={cn(PILL, 'w-full bg-ink text-cream transition-colors group-hover:bg-ink-2')}>{children}</span>
    </button>
  );
}

export function Hairline({ className }: { className?: string }) {
  return <div role="presentation" className={cn('h-px w-full bg-hair', className)} />;
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn('font-site text-[22px] leading-none font-semibold tracking-[-0.02em] text-cream', className)}>
      Lapor<span className="bg-[linear-gradient(114.41deg,#0ae448_20.74%,#abff84_65.5%)] bg-clip-text text-transparent">Jalan</span>
    </span>
  );
}

// Pembungkus bagian: lebar maks 1280px, jarak antar-bagian 80–120px.
export function Section({ id, className, children }: { id?: string; className?: string; children: ReactNode }) {
  return (
    <section id={id} className={cn('relative mx-auto w-full max-w-[1280px] px-5 py-20 md:px-8 md:py-[108px]', className)}>
      {children}
    </section>
  );
}
