import { Eyebrow, Wordmark } from './parts';
import { scrollToId } from './Nav';

export function Footer({ onLogin }: { onLogin: () => void }) {
  const link = 'font-site text-[16px] leading-[1.15] text-cream transition-opacity hover:opacity-70 focus-visible:outline-2 focus-visible:outline-cream';
  const go = (id: string) => (e: React.MouseEvent) => { e.preventDefault(); scrollToId(id); };
  return (
    <footer className="border-t border-hair bg-ink-2">
      <div className="mx-auto grid max-w-[1280px] gap-12 px-5 py-16 md:grid-cols-[1.5fr_1fr_1fr_1fr] md:px-8 md:py-20">
        <div>
          <Wordmark className="text-[28px]" />
          <Eyebrow className="mt-6 text-chalk">Prototipe workshop CHAT Ekraf 2026</Eyebrow>
          <p className="mt-4 max-w-[30ch] font-site text-[16px] leading-[1.4] text-chalk">Seluruh data pada aplikasi ini fiktif. Dibuat untuk belajar membangun aplikasi dengan AI yang tetap aman.</p>
        </div>
        <nav aria-label="Fitur">
          <p className="mb-4 font-site text-[14px] text-chalk">Fitur</p>
          <ul className="grid gap-3">
            <li><a className={`${link} text-azure`} href="#fitur-peta" onClick={go('fitur-peta')}>Peta</a></li>
            <li><a className={`${link} text-blush`} href="#fitur-bukti" onClick={go('fitur-bukti')}>Bukti</a></li>
            <li><a className={`${link} text-orangey`} href="#fitur-progres" onClick={go('fitur-progres')}>Progres</a></li>
            <li><a className={`${link} text-lilac`} href="#fitur-akses" onClick={go('fitur-akses')}>Akses</a></li>
          </ul>
        </nav>
        <nav aria-label="Jelajahi">
          <p className="mb-4 font-site text-[14px] text-chalk">Jelajahi</p>
          <ul className="grid gap-3">
            <li><a className={link} href="#cara-kerja" onClick={go('cara-kerja')}>Cara kerja</a></li>
            <li><a className={link} href="#cuplikan" onClick={go('cuplikan')}>Cuplikan</a></li>
            <li><a className={link} href="#keamanan" onClick={go('keamanan')}>Keamanan</a></li>
          </ul>
        </nav>
        <nav aria-label="Akun">
          <p className="mb-4 font-site text-[14px] text-chalk">Akun</p>
          <ul className="grid gap-3">
            <li><a className={link} href="/masuk" onClick={(e) => { e.preventDefault(); onLogin(); }}>Masuk</a></li>
          </ul>
        </nav>
      </div>
      <div className="border-t border-hair">
        <p className="mx-auto max-w-[1280px] px-5 py-6 font-site text-[14px] leading-[1.4] text-chalk md:px-8">© 2026 LaporJalan · Malang Creative Center · Dibangun dengan React, GSAP, dan Supabase.</p>
      </div>
    </footer>
  );
}
