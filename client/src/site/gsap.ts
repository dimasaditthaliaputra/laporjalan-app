import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(ScrollTrigger, useGSAP);

export { gsap, ScrollTrigger, useGSAP };

// Animasi hanya berjalan bila pengguna tidak meminta gerak berkurang; selain itu konten langsung tampil final.
export const MOTION_OK = '(prefers-reduced-motion: no-preference)';
export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
