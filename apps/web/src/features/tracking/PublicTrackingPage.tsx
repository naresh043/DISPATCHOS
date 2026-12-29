import { CheckCircle2, Clock, MapPin, ShieldCheck, Truck } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { Alert } from '@/components/feedback/Alert';
import { Skeleton } from '@/components/feedback/Skeleton';
import { LeafletMap } from '@/components/maps/LeafletMap';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { normalizeApiError } from '@/services/api/baseApi';
import { useGetPublicTrackingQuery } from '@/services/api/deliveryApi';

export function PublicTrackingPage() {
  const { trackingToken = '' } = useParams();
  const { data, isLoading, error } = useGetPublicTrackingQuery(trackingToken, {
    skip: !trackingToken,
    pollingInterval: 15_000,
  });

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-28 w-full rounded-3xl" />
          <Skeleton className="h-72 w-full rounded-2xl" />
        </div>
      ) : error || !data ? (
        <Alert variant="danger" title="Tracking link unavailable">
          {error ? normalizeApiError(error).message : 'Tracking token not found.'}
        </Alert>
      ) : (
        <>
          <section className="auth-showcase relative overflow-hidden rounded-3xl p-6 text-white shadow-[var(--shadow-md)]">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-300">
                  {data.organizationName} · Live Tracking
                </p>
                <h1 className="font-[family-name:var(--font-display)] text-2xl font-extrabold tracking-tight">
                  {data.deliveryStatus.replace(/_/g, ' ')}
                </h1>
                <p className="font-mono text-xs text-slate-300">
                  ID: TRK-{data.trackingToken.slice(0, 10).toUpperCase()}
                </p>
              </div>
              <Badge className="border-white/25 bg-white/15 text-white backdrop-blur-sm">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>~{data.estimatedMinutes} min ETA</span>
              </Badge>
            </div>
          </section>

          <Card className="overflow-hidden">
            <CardContent className="p-3 sm:p-4">
              <LeafletMap
                center={[
                  data.pickupSummary.location.coordinates[1],
                  data.pickupSummary.location.coordinates[0],
                ]}
                zoom={12}
                className="h-[300px] sm:h-[360px]"
                markers={[
                  {
                    id: 't-pick',
                    lat: data.pickupSummary.location.coordinates[1],
                    lng: data.pickupSummary.location.coordinates[0],
                    label: 'Pickup',
                    color: '#4f46e5',
                  },
                  {
                    id: 't-drop',
                    lat: data.dropoffSummary.location.coordinates[1],
                    lng: data.dropoffSummary.location.coordinates[0],
                    label: 'Drop-off',
                    color: '#059669',
                  },
                  ...(data.driverSummary?.currentLocation
                    ? [
                        {
                          id: 't-driver',
                          lat: data.driverSummary.currentLocation.coordinates[1],
                          lng: data.driverSummary.currentLocation.coordinates[0],
                          label: `${data.driverSummary.firstName} (Driver)`,
                          color: '#f59e0b',
                        },
                      ]
                    : []),
                ]}
              />
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Card className="p-5">
              <div className="flex items-start gap-3">
                <MapPin className="mt-0.5 h-4.5 w-4.5 text-indigo-500" aria-hidden="true" />
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Pickup
                  </p>
                  <p className="mt-1 text-sm font-medium">{data.pickupSummary.address}</p>
                </div>
              </div>
            </Card>
            <Card className="p-5">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-4.5 w-4.5 text-emerald-500" aria-hidden="true" />
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Drop-off
                  </p>
                  <p className="mt-1 text-sm font-medium">{data.dropoffSummary.address}</p>
                </div>
              </div>
            </Card>
          </div>

          {data.driverSummary ? (
            <Card className="p-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                    <Truck className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-bold">{data.driverSummary.firstName}</p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {data.driverSummary.vehicleType ?? 'Delivery Partner'} ·{' '}
                      {data.driverSummary.maskedPhone}
                    </p>
                  </div>
                </div>
                <Badge variant="success">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Privacy Protected</span>
                </Badge>
              </div>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle as="h2">Delivery Timeline</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="space-y-3 border-l-2 border-[var(--border-subtle)] pl-5 text-sm">
                {data.timeline.map((step, idx) => (
                  <li key={`${step.status}-${idx}`} className="relative">
                    <span className="absolute top-1 -left-[27px] h-3 w-3 rounded-full bg-[var(--accent-secondary)] ring-4 ring-[var(--bg-surface)]" />
                    <p className="font-semibold">{step.status.replace(/_/g, ' ')}</p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {new Date(step.timestamp).toLocaleString()}
                    </p>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>

          <p className="text-center text-[11px] text-[var(--text-muted)]">
            Zero-PII public view — delivery OTPs and personal contact details are never exposed here.
          </p>
        </>
      )}
    </div>
  );
}
