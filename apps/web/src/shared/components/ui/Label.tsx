import type { LabelHTMLAttributes } from 'react';
import { cn } from '@/shared/utils/cn';

export interface LabelProps extends LabelHTMLAttributes<HTMLLabelElement> {
  required?: boolean;
}

export function Label({
  required = false,
  className,
  children,
  ...props
}: LabelProps) {
  return (
    <label
      className={cn(
        'block text-sm font-medium text-[var(--text-primary)]',
        className
      )}
      {...props}
    >
      {children}
      {required ? (
        <span className="ml-1 text-[var(--status-danger)]" aria-hidden="true">
          *
        </span>
      ) : null}
    </label>
  );
}
