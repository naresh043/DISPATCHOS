import { Monitor, Moon, Sun } from 'lucide-react';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { cn } from '@/shared/utils/cn';
import { setThemePreference, type ThemePreference } from './themeSlice';

const THEME_OPTIONS: ReadonlyArray<{
  value: ThemePreference;
  label: string;
  Icon: typeof Sun;
}> = [
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
  { value: 'system', label: 'System', Icon: Monitor },
];

export function ThemeToggle() {
  const dispatch = useAppDispatch();
  const preference = useAppSelector((state) => state.theme.preference);

  return (
    <div
      role="group"
      aria-label="Color theme"
      className="inline-flex items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-0.5"
    >
      {THEME_OPTIONS.map(({ value, label, Icon }) => {
        const isActive = preference === value;
        return (
          <button
            key={value}
            type="button"
            aria-pressed={isActive}
            aria-label={`Switch theme to ${label}`}
            onClick={() => dispatch(setThemePreference(value))}
            className={cn(
              'inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] px-2 py-1.5 text-xs font-medium transition-all duration-150 md:px-2.5',
              isActive
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            )}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden md:inline">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
