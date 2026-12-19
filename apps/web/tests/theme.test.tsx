import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ThemeToggle } from '@/features/theme/ThemeToggle';
import {
  THEME_STORAGE_KEY,
  readStoredThemePreference,
} from '@/features/theme/themeSlice';
import { renderWithProviders } from './test-utils';

function mockMatchMedia(initialMatches: boolean) {
  let matches = initialMatches;
  const listeners = new Set<(event: MediaQueryListEvent) => void>();

  const mql = {
    get matches() {
      return matches;
    },
    media: '(prefers-color-scheme: dark)',
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn((_event: string, cb: (e: MediaQueryListEvent) => void) => {
      listeners.add(cb);
    }),
    removeEventListener: vi.fn(
      (_event: string, cb: (e: MediaQueryListEvent) => void) => {
        listeners.delete(cb);
      }
    ),
    dispatchEvent: vi.fn(),
  };

  vi.spyOn(window, 'matchMedia').mockImplementation(
    () => mql as unknown as MediaQueryList
  );

  return {
    triggerChange(nextMatches: boolean) {
      matches = nextMatches;
      for (const listener of listeners) {
        listener({ matches: nextMatches } as MediaQueryListEvent);
      }
    },
  };
}

describe('Theme Provider & ThemeToggle', () => {
  it('switches between light, dark, and system modes and persists to localStorage', async () => {
    mockMatchMedia(false);
    const user = userEvent.setup();

    renderWithProviders(<ThemeToggle />);

    const lightBtn = screen.getByRole('button', { name: 'Switch theme to Light' });
    const darkBtn = screen.getByRole('button', { name: 'Switch theme to Dark' });
    const systemBtn = screen.getByRole('button', {
      name: 'Switch theme to System',
    });

    expect(systemBtn).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    await user.click(darkBtn);
    expect(darkBtn).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');

    await user.click(lightBtn);
    expect(lightBtn).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
  });

  it('reads persisted theme preference from localStorage', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    expect(readStoredThemePreference()).toBe('dark');

    window.localStorage.setItem(THEME_STORAGE_KEY, 'invalid-value');
    expect(readStoredThemePreference()).toBe('system');
  });

  it('responds dynamically to OS system color-scheme changes when in system mode', () => {
    const media = mockMatchMedia(true);

    renderWithProviders(<ThemeToggle />);
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    act(() => {
      media.triggerChange(false);
    });
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });
});
