import { useEffect } from 'react';
import { ScrollTrigger } from './gsap';
import { Banner, Nav } from './Nav';
import { Hero } from './Hero';
import { Marquee } from './Marquee';
import { Statement } from './Statement';
import { Stats } from './Stats';
import { Features } from './Features';
import { Steps } from './Steps';
import { Showcase } from './Showcase';
import { Security } from './Security';
import { FinalCta } from './FinalCta';
import { Footer } from './Footer';

// Halaman publik "/": dirakit dari bagian-bagian bergaya DESIGN.md (kanvas gelap, krem, taksonomi warna).
export default function Landing({ onLogin }: { onLogin: () => void }) {
  // Posisi pemicu gulir dihitung ulang setelah font dan gambar selesai dimuat.
  useEffect(() => {
    const refresh = () => ScrollTrigger.refresh();
    document.fonts?.ready.then(refresh);
    addEventListener('load', refresh);
    return () => removeEventListener('load', refresh);
  }, []);

  return (
    <div className="min-h-dvh bg-ink font-site text-cream selection:bg-neon selection:text-ink">
      <a href="#utama" className="sr-only z-[100] rounded-full border border-cream bg-ink px-5 py-3 focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Lompat ke konten</a>
      <Banner />
      <Nav onLogin={onLogin} />
      <main id="utama">
        <Hero onStart={onLogin} />
        <Marquee />
        <Statement />
        <Stats />
        <Features onTry={onLogin} />
        <Steps />
        <Showcase />
        <Security />
        <FinalCta onStart={onLogin} />
      </main>
      <Footer onLogin={onLogin} />
    </div>
  );
}
