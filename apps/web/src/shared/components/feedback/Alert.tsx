import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/shared/utils/cn';

export type AlertVariant = 'info' | 'success' | 'warning' | 'danger';

export interface AlertProps {
  variant?: AlertVariant;
  title?: string;
  children: ReactNode;
  onDismiss?: () => void;
  className?: string;
}

const VARIANT_STYLES: Record<
  AlertVariant,
  { container: string; icon: typeof Info }
> = {
  info: {
    container:
      'border-[var(--status-info)]/30 bg-[var(--status-info-bg)] text-[var(--text-primary)]',
    icon: Info,
  },
  success: {
    container:
      'border-[var(--status-success)]/30 bg-[var(--status-success-bg)] text-[var(--text-primary)]',
    icon: CheckCircle2,
  },
  warning: {
    container:
      'border-[var(--status-warning)]/30 bg-[var(--status-warning-bg)] text-[var(--text-primary)]',
    icon: AlertTriangle,
  },
  danger: {
    container:
      'border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] text-[var(--text-primary)]',
    icon: AlertCircle,
  },
};

const ICON_COLOR: Record<AlertVariant, string> = {
  info: 'text-[var(--status-info)]',
  success: 'text-[var(--status-success)]',
  warning: 'text-[var(--status-warning)]',
  danger: 'text-[var(--status-danger)]',
};

export function Alert({
  variant = 'info',
  title,
  children,
  onDismiss,
  className,
}: AlertProps) {
  const { container, icon: Icon } = VARIANT_STYLES[variant];

  return (
    <div
      role={variant === 'danger' || variant === 'warning' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-3 rounded-lg border px-4 py-3 text-sm',
        container,
        className
      )}
    >
      <Icon
        className={cn('mt-0.5 h-4 w-4 shrink-0', ICON_COLOR[variant])}
        aria-hidden="true"
      />
      <div className="flex-1 space-y-1">
        {title ? <p className="font-semibold leading-tight">{title}</p> : null}
        <div className="text-[var(--text-secondary)]">{children}</div>
      </div>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss alert"
          className="rounded p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
