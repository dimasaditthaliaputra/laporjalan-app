import { useCallback, useEffect, useState } from 'react';

// Router minimal berbasis History API untuk dua halaman publik: "/" (landing) dan "/masuk" (login).
// Server menyajikan index.html untuk rute tanpa ekstensi, jadi muat-ulang di /masuk tetap berfungsi.
export function useRoute() {
  const [path, setPath] = useState(() => location.pathname);

  useEffect(() => {
    const onPop = () => setPath(location.pathname);
    addEventListener('popstate', onPop);
    return () => removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((to: string, { replace = false }: { replace?: boolean } = {}) => {
    if (to === location.pathname) return;
    if (replace) history.replaceState(null, '', to);
    else history.pushState(null, '', to);
    setPath(to);
    window.scrollTo(0, 0);
  }, []);

  return { path, navigate };
}
