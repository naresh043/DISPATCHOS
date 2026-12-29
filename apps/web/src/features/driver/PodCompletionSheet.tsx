import {
  haversineDistanceKm,
  type DeliveryDto,
} from '@dispatchos/shared';
import {
  Camera,
  CheckCircle2,
  MapPin,
  ShieldCheck,
  Trash2,
  Upload,
  Wallet,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { useAppDispatch } from '@/app/hooks';
import { Alert } from '@/shared/components/feedback/Alert';
import { Badge } from '@/shared/components/ui/Badge';
import { Button } from '@/shared/components/ui/Button';
import { Dialog } from '@/shared/components/ui/Dialog';
import { pushToast } from '@/shared/notifications/toastSlice';
import { normalizeApiError } from '@/shared/api/baseApi';
import {
  useCompleteDeliveryMutation,
  useGetDeliveryProofQuery,
  useSettleDeliveryPaymentMutation,
  useUploadDeliveryProofMutation,
  useVerifyDeliveryOtpMutation,
} from '@/shared/api/podApi';
import { cn } from '@/shared/utils/cn';
import { SignaturePad } from './SignaturePad';

const MAX_BYTES = 5 * 1024 * 1024;

interface PodCompletionSheetProps {
  delivery: DeliveryDto | null;
  currentCoords: [number, number]; // [lng, lat]
  onClose: () => void;
}

export function PodCompletionSheet({
  delivery,
  currentCoords,
  onClose,
}: PodCompletionSheetProps) {
  const dispatch = useAppDispatch();
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [photoName, setPhotoName] = useState<string | null>(null);
  const [photoSizeLabel, setPhotoSizeLabel] = useState<string | null>(null);
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  const { data: proof } = useGetDeliveryProofQuery(delivery?.id ?? '', {
    skip: !delivery,
  });
  const [verifyOtp, { isLoading: isVerifying, error: verifyError }] =
    useVerifyDeliveryOtpMutation();
  const [uploadProof, { isLoading: isUploading, error: uploadError }] =
    useUploadDeliveryProofMutation();
  const [completeDelivery, { isLoading: isCompleting, error: completeError }] =
    useCompleteDeliveryMutation();
  const [settlePayment, { isLoading: isSettling }] =
    useSettleDeliveryPaymentMutation();

  if (!delivery) return null;

  const otpValue = digits.join('');
  const isOtpVerified = Boolean(proof?.otpVerifiedAt);
  const attemptsUsed = proof?.otpAttempts ?? 0;
  const attemptsLeft = Math.max(0, 5 - attemptsUsed);
  const isLocked = attemptsUsed >= 5 && !isOtpVerified;

  const distanceMeters = Math.round(
    haversineDistanceKm(currentCoords, delivery.dropoff.location.coordinates) *
      1000
  );

  const handleDigitChange = (idx: number, raw: string) => {
    const clean = raw.replace(/\D/g, '');
    if (clean.length > 1) {
      // Handle full 6-digit paste smoothly
      const sliced = clean.slice(0, 6).split('');
      const next = ['', '', '', '', '', ''];
      sliced.forEach((ch, i) => {
        next[i] = ch;
      });
      setDigits(next);
      const focusIdx = Math.min(sliced.length, 5);
      inputRefs.current[focusIdx]?.focus();
      return;
    }
    const next = [...digits];
    next[idx] = clean;
    setDigits(next);
    if (clean && idx < 5) {
      inputRefs.current[idx + 1]?.focus();
    }
  };

  const handleDigitKeyDown = (
    idx: number,
    e: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (e.key === 'Backspace' && !digits[idx] && idx > 0) {
      inputRefs.current[idx - 1]?.focus();
    }
  };

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    setLocalError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setLocalError('Please choose a valid JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setLocalError('Image exceeds the 5 MB limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoDataUrl(reader.result);
        setPhotoName(file.name);
        setPhotoSizeLabel(`${(file.size / 1024).toFixed(0)} KB`);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleVerifyOtp = async () => {
    if (otpValue.length !== 6) return;
    setLocalError(null);
    try {
      await verifyOtp({
        deliveryId: delivery.id,
        body: { otp: otpValue },
      }).unwrap();
      dispatch(
        pushToast({ title: 'OTP verified!', variant: 'success' })
      );
    } catch {
      // Displayed via verifyError
    }
  };

  const handleComplete = async () => {
    setLocalError(null);
    try {
      // 1. Upload photo / signature artifacts if selected
      if (photoDataUrl || signatureDataUrl) {
        await uploadProof({
          deliveryId: delivery.id,
          body: {
            ...(photoDataUrl ? { photoBase64: photoDataUrl } : {}),
            ...(signatureDataUrl ? { signatureBase64: signatureDataUrl } : {}),
            location: { type: 'Point', coordinates: currentCoords },
            ...(notes.trim() ? { notes: notes.trim() } : {}),
          },
        }).unwrap();
      }

      // 2. Finalize delivery (verifies OTP inline if not already verified)
      await completeDelivery({
        deliveryId: delivery.id,
        body: {
          ...(!isOtpVerified && otpValue.length === 6 ? { otp: otpValue } : {}),
          location: { type: 'Point', coordinates: currentCoords },
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        },
      }).unwrap();

      dispatch(
        pushToast({
          title: 'Delivery completed!',
          description:
            delivery.paymentMethod === 'COD' &&
            delivery.paymentStatus === 'PENDING'
              ? 'Proof recorded. Confirm COD cash collection separately if collected.'
              : 'Proof of Delivery verified and recorded.',
          variant: 'success',
        })
      );
      onClose();
    } catch {
      // Displayed inline via mutation errors
    }
  };

  const handleSettleCod = async () => {
    try {
      await settlePayment({
        deliveryId: delivery.id,
        body: { paymentStatus: 'PAID', notes: 'Cash collected by rider' },
      }).unwrap();
      dispatch(
        pushToast({ title: 'COD payment marked PAID', variant: 'success' })
      );
    } catch (err) {
      dispatch(
        pushToast({ title: normalizeApiError(err).message, variant: 'danger' })
      );
    }
  };

  const activeError =
    localError ??
    (verifyError ? normalizeApiError(verifyError).message : null) ??
    (uploadError ? normalizeApiError(uploadError).message : null) ??
    (completeError ? normalizeApiError(completeError).message : null);

  return (
    <Dialog
      open={Boolean(delivery)}
      onClose={onClose}
      title="Proof of Delivery (POD)"
      description={`${delivery.externalReferenceId ?? delivery.trackingToken.slice(0, 10)} · ${delivery.dropoff.contactName}`}
      className="w-full max-w-[min(100vw,32rem)]"
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Close
          </Button>
          <Button
            variant="primary"
            size="md"
            className="bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-600"
            isLoading={isUploading || isCompleting}
            disabled={isLocked || (!isOtpVerified && otpValue.length !== 6)}
            onClick={() => void handleComplete()}
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>Complete Delivery</span>
          </Button>
        </>
      }
    >
      <div className="min-w-0 space-y-5">
        {activeError ? <Alert variant="danger">{activeError}</Alert> : null}

        {/* Proximity & COD banner */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 px-3.5 py-2.5 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <MapPin className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
            {distanceMeters < 1000
              ? `${distanceMeters} m from drop-off`
              : `${(distanceMeters / 1000).toFixed(1)} km from drop-off`}
          </span>
          <Badge
            variant={delivery.paymentStatus === 'PAID' ? 'success' : 'warning'}
          >
            {delivery.paymentMethod} · {delivery.paymentStatus}
          </Badge>
        </div>

        {/* Independent COD cash collection CTA */}
        {delivery.paymentMethod === 'COD' &&
        delivery.paymentStatus === 'PENDING' ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs">
            <div className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-200">
              <Wallet className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Collect {delivery.pricing.currency}{' '}
                {(delivery.pricing.totalMinor / 100).toFixed(2)} cash
              </span>
            </div>
            <Button
              size="sm"
              variant="outline"
              isLoading={isSettling}
              onClick={() => void handleSettleCod()}
            >
              Mark Cash Paid
            </Button>
          </div>
        ) : null}

        {/* 6-Digit Segmented OTP Input */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
              <ShieldCheck
                className={cn(
                  'h-4 w-4',
                  isOtpVerified ? 'text-emerald-500' : 'text-[var(--accent-primary)]'
                )}
                aria-hidden="true"
              />
              <span>Customer 6-Digit OTP</span>
            </label>
            {isOtpVerified ? (
              <Badge variant="success">Verified</Badge>
            ) : (
              <Badge variant={isLocked ? 'danger' : 'neutral'}>
                {isLocked ? 'Locked (5/5)' : `${attemptsLeft}/5 attempts left`}
              </Badge>
            )}
          </div>

          {!isOtpVerified ? (
            <>
              <div className="grid grid-cols-6 gap-1.5 sm:gap-2">
                {digits.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      inputRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    disabled={isLocked}
                    value={digit}
                    aria-label={`OTP digit ${idx + 1}`}
                    onChange={(e) => handleDigitChange(idx, e.target.value)}
                    onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                    className={cn(
                      'h-12 w-full rounded-xl border bg-[var(--bg-surface)] text-center font-mono text-lg font-extrabold text-[var(--text-primary)] transition-all focus:border-[var(--accent-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/25 disabled:opacity-50 sm:h-13',
                      isLocked
                        ? 'border-rose-500/60'
                        : 'border-[var(--border-strong)]'
                    )}
                  />
                ))}
              </div>
              <div className="flex justify-end">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={otpValue.length !== 6 || isLocked}
                  isLoading={isVerifying}
                  onClick={() => void handleVerifyOtp()}
                >
                  Verify OTP First
                </Button>
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
              Customer OTP verified successfully. Ready to finish drop-off!
            </div>
          )}
        </div>

        {/* Photo Upload */}
        <div className="space-y-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
            <Camera className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            Delivery Photo (JPEG / PNG / WebP, max 5 MB)
          </span>

          {photoDataUrl ? (
            <div className="relative overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]">
              <img
                src={photoDataUrl}
                alt="Delivery proof preview"
                className="h-40 w-full object-cover"
              />
              <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                <span className="truncate font-mono text-[var(--text-secondary)]">
                  {photoName} · {photoSizeLabel}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setPhotoDataUrl(null);
                    setPhotoName(null);
                    setPhotoSizeLabel(null);
                  }}
                  aria-label="Remove photo"
                  className="cursor-pointer rounded-lg p-1 text-rose-600 hover:bg-rose-500/10"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : (
            <label className="flex min-h-20 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-muted)]/35 px-4 py-4 text-center text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--accent-primary-soft)]/30">
              <Upload className="h-5 w-5 text-[var(--accent-primary)]" aria-hidden="true" />
              <span className="font-semibold text-[var(--text-primary)]">
                Tap to take photo or choose image
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">
                Magic-byte validated on server
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                className="sr-only"
                onChange={handlePhotoSelect}
              />
            </label>
          )}
        </div>

        {/* HTML5 Digital Signature Pad */}
        <SignaturePad onChange={setSignatureDataUrl} />

        {/* Notes */}
        <div className="space-y-1.5">
          <label
            htmlFor="pod-notes"
            className="block text-xs font-semibold text-[var(--text-primary)]"
          >
            Handover Notes (Optional)
          </label>
          <textarea
            id="pod-notes"
            rows={2}
            maxLength={500}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Left with security guard at Gate 2"
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/20"
          />
        </div>
      </div>
    </Dialog>
  );
}
