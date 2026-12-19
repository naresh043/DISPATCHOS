import type { HTMLAttributes } from 'react';
import { cn } from '@/utils/cn';

export type BadgeVariant = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  neutral:
    'border-[var(--border-subtle)] bg-[var(--bg-muted)] text-[var(--text-secondary)]',
  info:
    'border-[var(--status-info)]/30 bg-[var(--status-info-bg)] text-[var(--status-info)]',
  success:
    'border-[var(--status-success)]/30 bg-[var(--status-success-bg)] text-[var(--status-success)]',
  warning:
    'border-[var(--status-warning)]/30 bg-[var(--status-warning-bg)] text-[var(--status-warning)]',
  danger:
    'border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] text-[var(--status-danger)]',
};

export function Badge({
  variant = 'neutral',
  className,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium',
        BADGE_CLASSES[variant],
        className
      )}
      {...props}
    />
  );
}
