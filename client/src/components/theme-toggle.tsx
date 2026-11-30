import { Monitor, Moon, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useTheme, type Theme } from '@/theme';

const NEXT: Record<Theme, Theme> = { light: 'dark', dark: 'system', system: 'light' };
const LABEL: Record<Theme, string> = { light: 'Tema terang', dark: 'Tema gelap', system: 'Tema mengikuti sistem' };

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const Icon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor;
  return (
    <Button variant="ghost" size="icon" aria-label={`${LABEL[theme]}. Klik untuk mengganti`} title={LABEL[theme]} onClick={() => setTheme(NEXT[theme])}>
      <Icon />
    </Button>
  );
}
