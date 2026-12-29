import type { CustomerOrderDto, DeliveryStatus } from '@dispatchos/shared';
import { ExternalLink, PackagePlus, ShoppingBag, Star } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAppDispatch } from '@/app/hooks';
import { Alert } from '@/shared/components/feedback/Alert';
import { Skeleton } from '@/shared/components/feedback/Skeleton';
import { PageHeader } from '@/shared/components/layout/PageHeader';
import { Badge, type BadgeVariant } from '@/shared/components/ui/Badge';
import { Button, buttonVariants } from '@/shared/components/ui/Button';
import { Card, CardContent } from '@/shared/components/ui/Card';
import { Dialog } from '@/shared/components/ui/Dialog';
import { Input } from '@/shared/components/ui/Input';
import { Label } from '@/shared/components/ui/Label';
import { pushToast } from '@/shared/notifications/toastSlice';
import { normalizeApiError } from '@/shared/api/baseApi';
import {
  useCancelCustomerOrderMutation,
  useGetMyCustomerOrdersQuery,
  useRateCustomerOrderMutation,
} from '@/shared/api/deliveryApi';
import { CustomerOtpBadge } from './CustomerOtpBadge';

function badgeFor(status: DeliveryStatus): BadgeVariant {
  if (status === 'DELIVERED') return 'success';
  if (status === 'CANCELLED' || status === 'FAILED') return 'danger';
  if (status === 'QUEUED' || status === 'CREATED') return 'info';
  return 'warning';
}

export function CustomerOrdersPage() {
  const dispatch = useAppDispatch();
  const { data, isLoading, error } = useGetMyCustomerOrdersQuery({ page: 1, limit: 30 });
  const [cancelOrder, { isLoading: isCancelling, error: cancelError }] =
    useCancelCustomerOrderMutation();
  const [rateOrder, { isLoading: isRating, error: rateError }] =
    useRateCustomerOrderMutation();

  const [cancelTarget, setCancelTarget] = useState<CustomerOrderDto | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [rateTarget, setRateTarget] = useState<CustomerOrderDto | null>(null);
  const [score, setScore] = useState(5);
  const [comment, setComment] = useState('');

  const handleCancel = async () => {
    if (!cancelTarget || cancelReason.trim().length < 3) return;
    try {
      await cancelOrder({
        id: cancelTarget.id,
        body: { reason: cancelReason.trim() },
      }).unwrap();
      dispatch(pushToast({ title: 'Order cancelled', variant: 'info' }));
      setCancelTarget(null);
      setCancelReason('');
    } catch {
      // Displayed inline
    }
  };

  const handleRate = async () => {
    if (!rateTarget) return;
    try {
      await rateOrder({
        id: rateTarget.id,
        body: { score, comment: comment.trim() },
      }).unwrap();
      dispatch(pushToast({ title: 'Thank you for rating!', variant: 'success' }));
      setRateTarget(null);
      setComment('');
      setScore(5);
    } catch {
      // Displayed inline
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<ShoppingBag className="h-5 w-5" aria-hidden="true" />}
        title="My Orders"
        description="Track active deliveries, cancel eligible orders, and rate completed trips."
        actions={
          <Link to="/customer/book" className={buttonVariants({ variant: 'primary' })}>
            <PackagePlus className="h-4 w-4" aria-hidden="true" />
            <span>Book Delivery</span>
          </Link>
        }
      />

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full rounded-2xl" />
          <Skeleton className="h-24 w-full rounded-2xl" />
        </div>
      ) : error ? (
        <Alert variant="danger">{normalizeApiError(error).message}</Alert>
      ) : !data || data.items.length === 0 ? (
        <Card className="p-10 text-center">
          <p className="text-sm font-semibold">No orders placed yet</p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Book your first point-to-point delivery to track it live.
          </p>
          <Link
            to="/customer/book"
            className={buttonVariants({ className: 'mt-4', size: 'sm' })}
          >
            Book a Delivery
          </Link>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {data.items.map((order) => (
            <Card key={order.id} className="overflow-hidden">
              <CardContent className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-xs font-bold text-[var(--text-muted)]">
                      TRK-{order.trackingToken.slice(0, 8).toUpperCase()}
                    </p>
                    <p className="text-sm font-bold">{order.package.description}</p>
                  </div>
                  <Badge variant={badgeFor(order.deliveryStatus)}>
                    {order.deliveryStatus}
                  </Badge>
                </div>

                <div className="space-y-1 text-xs text-[var(--text-secondary)]">
                  <p className="truncate">
                    <strong className="text-indigo-600 dark:text-indigo-300">From:</strong>{' '}
                    {order.pickup.address}
                  </p>
                  <p className="truncate">
                    <strong className="text-emerald-700 dark:text-emerald-300">To:</strong>{' '}
                    {order.dropoff.address}
                  </p>
                </div>

                {['ASSIGNED', 'PICKUP_EN_ROUTE', 'PICKED_UP', 'IN_TRANSIT', 'ARRIVED'].includes(
                  order.deliveryStatus
                ) ? (
                  <CustomerOtpBadge deliveryId={order.id} />
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
                  <span className="tabular-nums text-xs font-bold">
                    {order.pricing.currency} {(order.pricing.totalMinor / 100).toFixed(2)} ·{' '}
                    {order.paymentMethod}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <Link
                      to={`/track/${order.trackingToken}`}
                      className={buttonVariants({ variant: 'outline', size: 'sm' })}
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Track</span>
                    </Link>
                    {['CREATED', 'QUEUED', 'ASSIGNED'].includes(order.deliveryStatus) ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setCancelTarget(order)}
                      >
                        Cancel
                      </Button>
                    ) : null}
                    {order.deliveryStatus === 'DELIVERED' && !order.rating ? (
                      <Button
                        size="sm"
                        onClick={() => setRateTarget(order)}
                      >
                        <Star className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Rate</span>
                      </Button>
                    ) : null}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title="Cancel Order"
        footer={
          <>
            <Button variant="outline" onClick={() => setCancelTarget(null)}>
              Keep
            </Button>
            <Button
              variant="danger"
              isLoading={isCancelling}
              disabled={cancelReason.trim().length < 3}
              onClick={() => void handleCancel()}
            >
              Confirm Cancel
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {cancelError ? (
            <Alert variant="danger">{normalizeApiError(cancelError).message}</Alert>
          ) : null}
          <Label htmlFor="cust-cancel-reason" required>
            Reason
          </Label>
          <Input
            id="cust-cancel-reason"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Changed plans"
          />
        </div>
      </Dialog>

      <Dialog
        open={Boolean(rateTarget)}
        onClose={() => setRateTarget(null)}
        title="Rate Your Delivery"
        footer={
          <>
            <Button variant="outline" onClick={() => setRateTarget(null)}>
              Close
            </Button>
            <Button isLoading={isRating} onClick={() => void handleRate()}>
              Submit Rating
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {rateError ? (
            <Alert variant="danger">{normalizeApiError(rateError).message}</Alert>
          ) : null}
          <div className="flex items-center justify-center gap-2">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                aria-label={`Rate ${star} star${star === 1 ? '' : 's'}`}
                onClick={() => setScore(star)}
                className="cursor-pointer rounded-lg p-1.5 transition-transform hover:scale-110"
              >
                <Star
                  className={`h-8 w-8 ${
                    star <= score
                      ? 'fill-amber-400 text-amber-400'
                      : 'text-[var(--border-strong)]'
                  }`}
                />
              </button>
            ))}
          </div>
          <Input
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Optional feedback..."
          />
        </div>
      </Dialog>
    </div>
  );
}
