import { Copy, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { useAppDispatch } from '@/app/hooks';
import { Badge } from '@/shared/components/ui/Badge';
import { pushToast } from '@/shared/notifications/toastSlice';
import { useGetCustomerOtpQuery } from '@/shared/api/podApi';

export function CustomerOtpBadge({ deliveryId }: { deliveryId: string }) {
  const dispatch = useAppDispatch();
  const [revealed, setRevealed] = useState(true);
  const { data, isLoading, error } = useGetCustomerOtpQuery(deliveryId);

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 px-3.5 py-3 text-xs text-[var(--text-muted)]">
        <KeyRound className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
        <span>Loading handover OTP...</span>
      </div>
    );
  }
  if (error || !data) return null;

  const handleCopy = () => {
    void navigator.clipboard?.writeText(data.otp);
    dispatch(pushToast({ title: 'Delivery OTP copied', variant: 'success' }));
  };

  if (data.verified) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-200">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          Handover OTP Verified
        </span>
        <Badge variant="success">Verified</Badge>
      </div>
    );
  }

  return (
    <div className="space-y-2 rounded-2xl border border-indigo-500/30 bg-indigo-500/8 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
          <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
          Handover OTP
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setRevealed((v) => !v)}
            aria-label={revealed ? 'Hide OTP' : 'Show OTP'}
            className="cursor-pointer rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]"
          >
            {revealed ? (
              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={handleCopy}
            aria-label="Copy delivery OTP"
            className="cursor-pointer rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-6 gap-1.5">
        {data.otp.split('').map((ch, idx) => (
          <span
            key={idx}
            className="flex h-9 items-center justify-center rounded-lg border border-indigo-500/25 bg-[var(--bg-surface)] font-mono text-sm font-extrabold text-[var(--text-primary)] shadow-[var(--shadow-xs)]"
          >
            {revealed ? ch : '•'}
          </span>
        ))}
      </div>

      <p className="text-[10px] text-[var(--text-muted)]">
        Share only with your delivery partner upon arrival · Expires{' '}
        {new Date(data.expiresAt).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        })}
      </p>
    </div>
  );
}
