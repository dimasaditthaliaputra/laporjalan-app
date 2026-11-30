import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

// Bentuk 3D organik lembut: diterangi dari dalam lewat gradien bertingkat, tanpa bayangan (DESIGN.md).
// Ukuran/posisi diatur pemanggil; pembungkus terpisah menangani parallax sehingga tidak bentrok dengan animasi melayang.
const SHINE = 'radial-gradient(120% 120% at 28% 18%, rgb(255 255 255 / 0.55), transparent 46%)';

type Props = HTMLAttributes<HTMLDivElement>;

export function Pill3D({ className, style, ...p }: Props) {
  return <div aria-hidden className={cn('rounded-full', className)} style={{ background: `${SHINE}, linear-gradient(140deg, #00bae2 0%, #9d95ff 45%, #fec5fb 100%)`, ...style }} {...p} />;
}

export function Dome3D({ className, style, ...p }: Props) {
  return <div aria-hidden className={cn('rounded-t-full', className)} style={{ background: `${SHINE}, linear-gradient(170deg, #ffd34d 0%, #ff8709 60%, #ff5a1f 100%)`, ...style }} {...p} />;
}

export function Liquid3D({ className, style, ...p }: Props) {
  return <div aria-hidden data-morph className={className} style={{ borderRadius: '60% 40% 55% 45% / 50% 60% 40% 50%', background: `${SHINE}, linear-gradient(150deg, #9d95ff 0%, #f100cb 100%)`, ...style }} {...p} />;
}

export function Orb3D({ className, style, ...p }: Props) {
  return <div aria-hidden className={cn('rounded-full', className)} style={{ background: `${SHINE}, linear-gradient(135deg, #0ae448 0%, #abff84 100%)`, ...style }} {...p} />;
}

// Latar lembut berwarna untuk ilustrasi fitur (gradien dari warna disiplin ke tint terang).
export function Wash({ from, to, className }: { from: string; to: string; className?: string }) {
  return (
    <div
      aria-hidden
      data-float
      className={cn('absolute inset-[6%] rounded-[44%_56%_52%_48%/50%_44%_56%_50%]', className)}
      style={{ background: `${SHINE}, linear-gradient(145deg, ${from}, ${to})` }}
    />
  );
}
