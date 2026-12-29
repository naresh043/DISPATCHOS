import { X } from 'lucide-react';
import { useEffect } from 'react';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { dismissToast, type ToastItem } from '@/shared/notifications/toastSlice';
import { cn } from '@/shared/utils/cn';

const TOAST_VARIANT_ACCENT: Record<ToastItem['variant'], string> = {
  info: 'border-l-4 border-l-[var(--status-info)]',
  success: 'border-l-4 border-l-[var(--status-success)]',
  warning: 'border-l-4 border-l-[var(--status-warning)]',
  danger: 'border-l-4 border-l-[var(--status-danger)]',
};

function ToastRow({ item }: { item: ToastItem }) {
  const dispatch = useAppDispatch();

  useEffect(() => {
    if (item.durationMs <= 0) return undefined;
    const timer = window.setTimeout(() => {
      dispatch(dismissToast(item.id));
    }, item.durationMs);
    return () => window.clearTimeout(timer);
  }, [dispatch, item.durationMs, item.id]);

  return (
    <div
      role="status"
      className={cn(
        'pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3 text-sm shadow-[var(--shadow-md)] sm:w-80',
        TOAST_VARIANT_ACCENT[item.variant]
      )}
    >
      <div className="flex-1 space-y-0.5">
        <p className="font-semibold text-[var(--text-primary)]">{item.title}</p>
        {item.description ? (
          <p className="text-xs text-[var(--text-secondary)]">
            {item.description}
          </p>
        ) : null}
      </div>
      <button
        type="button"
        aria-label={`Dismiss notification ${item.title}`}
        onClick={() => dispatch(dismissToast(item.id))}
        className="rounded p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastViewport() {
  const toasts = useAppSelector((state) => state.toasts.items);

  return (
    <div
      aria-live="polite"
      aria-label="Notifications"
      className="pointer-events-none fixed inset-x-3 bottom-20 z-50 flex flex-col items-end gap-2 sm:inset-x-auto sm:right-5 sm:bottom-20 lg:bottom-5"
    >
      {toasts.map((item) => (
        <ToastRow key={item.id} item={item} />
      ))}
    </div>
  );
}
