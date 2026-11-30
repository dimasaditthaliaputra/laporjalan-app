// Tema terang/gelap/ikuti sistem. Ditulis sendiri (bukan next-themes) karena library itu menyisipkan
// skrip inline yang diblokir CSP `script-src 'self'`.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Theme = 'light' | 'dark' | 'system';
const KEY = 'laporjalan-theme';

function readTheme(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' || v === 'system' ? v : 'system';
  } catch {
    return 'system'; // penyimpanan bisa diblokir (mode privat)
  }
}

const systemDark = () => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
export const resolveTheme = (t: Theme): 'light' | 'dark' => (t === 'system' ? (systemDark() ? 'dark' : 'light') : t);

function applyTheme(t: Theme) {
  document.documentElement.classList.toggle('dark', resolveTheme(t) === 'dark');
}

// Dipanggil sebelum render pertama agar tidak berkedip terang → gelap.
export const initTheme = () => applyTheme(readTheme());

interface Ctx {
  theme: Theme;
  resolved: 'light' | 'dark';
  setTheme: (t: Theme) => void;
}
const ThemeContext = createContext<Ctx>({ theme: 'system', resolved: 'light', setTheme: () => {} });

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(readTheme);
  const [resolved, setResolved] = useState<'light' | 'dark'>(() => resolveTheme(readTheme()));

  useEffect(() => {
    applyTheme(theme);
    setResolved(resolveTheme(theme));
    if (theme !== 'system') return;
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => { applyTheme('system'); setResolved(resolveTheme('system')); };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [theme]);

  const value = useMemo<Ctx>(() => ({
    theme,
    resolved,
    setTheme: (t) => {
      setThemeState(t);
      try { localStorage.setItem(KEY, t); } catch { /* abaikan */ }
    },
  }), [theme, resolved]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
