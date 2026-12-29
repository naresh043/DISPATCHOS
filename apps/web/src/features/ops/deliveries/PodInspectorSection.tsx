import {
  PERMISSIONS,
  hasPermissionInList,
  type DeliveryDto,
} from '@dispatchos/shared';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  PenLine,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { webEnv } from '@/app/env';
import { Alert } from '@/shared/components/feedback/Alert';
import { Badge } from '@/shared/components/ui/Badge';
import { Button } from '@/shared/components/ui/Button';
import { Input } from '@/shared/components/ui/Input';
import { Label } from '@/shared/components/ui/Label';
import { pushToast } from '@/shared/notifications/toastSlice';
import { normalizeApiError } from '@/shared/api/baseApi';
import {
  useCompleteDeliveryMutation,
  useGetDeliveryProofQuery,
  useSettleDeliveryPaymentMutation,
} from '@/shared/api/podApi';

function AuthenticatedProofImage({
  apiPath,
  alt,
}: {
  apiPath: string;
  alt: string;
}) {
  const accessToken = useAppSelector((s) => s.auth.accessToken);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let created: string | null = null;
    const base = webEnv.VITE_API_BASE_URL.replace(/\/+$/, '');
    const url = `${base}${apiPath}`;
    fetch(url, {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      credentials: 'include',
    })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!blob || !active) return;
        created = URL.createObjectURL(blob);
        setBlobUrl(created);
      })
      .catch(() => {});

    return () => {
      active = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [apiPath, accessToken]);

  if (!blobUrl) {
    return (
      <div className="flex h-32 items-center justify-center rounded-xl bg-[var(--bg-muted)] text-xs text-[var(--text-muted)]">
        Loading proof...
      </div>
    );
  }
  return (
    <img
      src={blobUrl}
      alt={alt}
      className="h-32 w-full rounded-xl border border-[var(--border-subtle)] bg-white object-contain"
    />
  );
}

export function PodInspectorSection({
  delivery,
  onDeliveryUpdated,
}: {
  delivery: DeliveryDto;
  onDeliveryUpdated: (updated: DeliveryDto) => void;
}) {
  const dispatch = useAppDispatch();
  const session = useAppSelector((s) => s.auth.session);
  const canOverride = session
    ? hasPermissionInList(session.permissions, PERMISSIONS.POD_OVERRIDE)
    : false;
  const canSettle = session
    ? hasPermissionInList(
        session.permissions,
        PERMISSIONS.DELIVERIES_STATUS_UPDATE
      ) || hasPermissionInList(session.permissions, PERMISSIONS.DISPATCH_ASSIGN)
    : false;

  const { data: proof, isLoading: isProofLoading } = useGetDeliveryProofQuery(
    delivery.id
  );
  const [completeDelivery, { isLoading: isOverriding, error: overrideError }] =
    useCompleteDeliveryMutation();
  const [settlePayment, { isLoading: isSettling, error: settleError }] =
    useSettleDeliveryPaymentMutation();

  const [overrideReason, setOverrideReason] = useState('');
  const [showOverride, setShowOverride] = useState(false);

  const handleOverrideComplete = async () => {
    if (overrideReason.trim().length < 5) return;
    try {
      const res = await completeDelivery({
        deliveryId: delivery.id,
        body: {
          overrideReason: overrideReason.trim(),
          location: delivery.dropoff.location,
        },
      }).unwrap();
      onDeliveryUpdated(res.delivery);
      setShowOverride(false);
      setOverrideReason('');
      dispatch(
        pushToast({
          title: 'Delivery completed via audited POD override',
          variant: 'warning',
        })
      );
    } catch {
      // Displayed inline
    }
  };

  const handlePaymentTransition = async (
    nextStatus: 'PAID' | 'FAILED' | 'REFUNDED'
  ) => {
    try {
      const updated = await settlePayment({
        deliveryId: delivery.id,
        body: {
          paymentStatus: nextStatus,
          notes: `Marked ${nextStatus} from Operations Dashboard`,
        },
      }).unwrap();
      onDeliveryUpdated(updated);
      dispatch(
        pushToast({
          title: `Payment status updated to ${nextStatus}`,
          variant: 'success',
        })
      );
    } catch {
      // Displayed inline
    }
  };

  return (
    <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Proof of Delivery &amp; Payment</span>
        </p>
        {isProofLoading ? (
          <Badge variant="neutral">Loading proof...</Badge>
        ) : proof ? (
          <Badge
            variant={
              proof.otpVerifiedAt
                ? 'success'
                : proof.isOverridden
                  ? 'warning'
                  : proof.failureReason
                    ? 'danger'
                    : 'neutral'
            }
          >
            {proof.otpVerifiedAt
              ? 'OTP Verified'
              : proof.isOverridden
                ? 'Overridden'
                : proof.failureReason
                  ? `Failed: ${proof.failureReason}`
                  : `OTP Pending (${proof.otpAttempts}/5)`}
          </Badge>
        ) : (
          <Badge variant="neutral">No proof yet</Badge>
        )}
      </div>

      {proof && (proof.photoUrl || proof.signatureUrl) ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {proof.photoUrl ? (
            <div className="space-y-1">
              <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-secondary)]">
                <Camera className="h-3 w-3" aria-hidden="true" />
                Delivery Photo
              </p>
              <AuthenticatedProofImage
                apiPath={proof.photoUrl}
                alt="Proof of delivery photo"
              />
            </div>
          ) : null}
          {proof.signatureUrl ? (
            <div className="space-y-1">
              <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-secondary)]">
                <PenLine className="h-3 w-3" aria-hidden="true" />
                Recipient Signature
              </p>
              <AuthenticatedProofImage
                apiPath={proof.signatureUrl}
                alt="Recipient signature"
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {proof && proof.dropoffDistanceMeters !== null ? (
        <p className="text-[11px] text-[var(--text-secondary)]">
          Drop-off proximity: <strong>{proof.dropoffDistanceMeters} m</strong>
          {proof.notes ? ` · "${proof.notes}"` : ''}
        </p>
      ) : null}

      {/* Independent Payment Settlement Control */}
      {canSettle ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]/45 p-3 text-xs">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>
              <strong>{delivery.paymentMethod}</strong> · Status:{' '}
              <strong>{delivery.paymentStatus}</strong>
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {delivery.paymentStatus === 'PENDING' ? (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  isLoading={isSettling}
                  onClick={() => void handlePaymentTransition('PAID')}
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                  <span>Mark Paid</span>
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  isLoading={isSettling}
                  onClick={() => void handlePaymentTransition('FAILED')}
                >
                  Mark Failed
                </Button>
              </>
            ) : delivery.paymentStatus === 'PAID' ? (
              <Button
                size="sm"
                variant="outline"
                isLoading={isSettling}
                onClick={() => void handlePaymentTransition('REFUNDED')}
              >
                Refund
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {settleError ? (
        <Alert variant="danger">{normalizeApiError(settleError).message}</Alert>
      ) : null}

      {/* Audited Dispatcher POD Override */}
      {canOverride && delivery.deliveryStatus === 'ARRIVED' ? (
        showOverride ? (
          <div className="space-y-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-200">
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              <span>Audited POD OTP Override</span>
            </div>
            {overrideError ? (
              <Alert variant="danger">
                {normalizeApiError(overrideError).message}
              </Alert>
            ) : null}
            <Label htmlFor="pod-override-reason" required>
              Override reason (logged permanently to AuditLog)
            </Label>
            <Input
              id="pod-override-reason"
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              placeholder="Customer phone dead; verified photo on file"
            />
            <div className="flex justify-end gap-2">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setShowOverride(false)}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                variant="danger"
                isLoading={isOverriding}
                disabled={overrideReason.trim().length < 5}
                onClick={() => void handleOverrideComplete()}
              >
                Override &amp; Complete
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex justify-end">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowOverride(true)}
            >
              <AlertTriangle className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
              <span>Override POD &amp; Complete</span>
            </Button>
          </div>
        )
      ) : null}
    </div>
  );
}
