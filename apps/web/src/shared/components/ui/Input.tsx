import { forwardRef, type InputHTMLAttributes } from 'react';
import { cn } from '@/shared/utils/cn';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ hasError = false, className, type = 'text', ...props }, ref) => {
    return (
      <input
        ref={ref}
        type={type}
        aria-invalid={hasError || undefined}
        className={cn(
          'flex h-10 w-full rounded-xl border bg-[var(--bg-surface)] px-3.5 py-2 text-sm text-[var(--text-primary)] shadow-[var(--shadow-xs)] placeholder:text-[var(--text-muted)] transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50',
          hasError
            ? 'border-[var(--status-danger)] focus-visible:outline-[var(--status-danger)]'
            : 'border-[var(--border-strong)] hover:border-[var(--accent-primary)]/50 focus:border-[var(--accent-primary)]',
          className
        )}
        {...props}
      />
    );
  }
);

Input.displayName = 'Input';
