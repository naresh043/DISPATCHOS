import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'dispatchos-theme';

export function readStoredThemePreference(): ThemePreference {
  if (typeof window === 'undefined') return 'system';
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') {
      return raw;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'system';
}

export function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light';
  }
  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
  return mediaQuery?.matches ? 'dark' : 'light';
}

export function resolveTheme(
  preference: ThemePreference,
  systemTheme: ResolvedTheme
): ResolvedTheme {
  return preference === 'system' ? systemTheme : preference;
}

interface ThemeState {
  preference: ThemePreference;
  resolved: ResolvedTheme;
}

const initialPreference = readStoredThemePreference();

const initialState: ThemeState = {
  preference: initialPreference,
  resolved: resolveTheme(initialPreference, getSystemTheme()),
};

const themeSlice = createSlice({
  name: 'theme',
  initialState,
  reducers: {
    setThemePreference(state, action: PayloadAction<ThemePreference>) {
      state.preference = action.payload;
      state.resolved = resolveTheme(action.payload, getSystemTheme());
    },
    syncSystemTheme(state, action: PayloadAction<ResolvedTheme>) {
      state.resolved = resolveTheme(state.preference, action.payload);
    },
  },
});

export const { setThemePreference, syncSystemTheme } = themeSlice.actions;
export const themeReducer = themeSlice.reducer;
