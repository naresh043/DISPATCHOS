import { useEffect, type PropsWithChildren } from 'react';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import {
  THEME_STORAGE_KEY,
  getSystemTheme,
  syncSystemTheme,
} from './themeSlice';

export function ThemeProvider({ children }: PropsWithChildren) {
  const dispatch = useAppDispatch();
  const { preference, resolved } = useAppSelector((state) => state.theme);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', resolved === 'dark');
    root.setAttribute('data-theme', resolved);
    root.style.colorScheme = resolved;
  }, [resolved]);

  useEffect(() => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, preference);
    } catch {
      // Ignore storage access errors
    }
  }, [preference]);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const handleChange = () => {
      dispatch(syncSystemTheme(getSystemTheme()));
    };

    dispatch(syncSystemTheme(getSystemTheme()));
    mediaQuery.addEventListener('change', handleChange);
    return () => {
      mediaQuery.removeEventListener('change', handleChange);
    };
  }, [dispatch]);

  return <>{children}</>;
}
