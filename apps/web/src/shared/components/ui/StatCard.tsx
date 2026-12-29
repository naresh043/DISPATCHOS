import type { ReactNode } from 'react';
import { cn } from '@/shared/utils/cn';

type StatTone = 'indigo' | 'emerald' | 'amber' | 'rose' | 'slate';

const TONE_ICON_CLASSES: Record<StatTone, string> = {
  indigo: 'bg-indigo-500/10 text-indigo-600 dark:bg-indigo-400/15 dark:text-indigo-300',
  emerald: 'bg-emerald-500/10 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300',
  amber: 'bg-amber-500/12 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300',
  rose: 'bg-rose-500/10 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300',
  slate: 'bg-[var(--bg-muted)] text-[var(--text-secondary)]',
};

interface StatCardProps {
  label: string;
  value: string | number;
  hint?: string;
  icon: ReactNode;
  tone?: StatTone;
  className?: string;
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'indigo',
  className,
}: StatCardProps) {
  return (
    <div
      className={cn(
        'group relative overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-sm)] transition-all duration-150 hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-md)]',
        className
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            {label}
          </p>
          <p className="tabular-nums font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-[1.75rem]">
            {value}
          </p>
          {hint ? (
            <p className="text-xs text-[var(--text-secondary)]">{hint}</p>
          ) : null}
        </div>
        <div
          className={cn(
            'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-transform duration-150 group-hover:scale-105',
            TONE_ICON_CLASSES[tone]
          )}
          aria-hidden="true"
        >
          {icon}
        </div>
      </div>
    </div>
  );
}
