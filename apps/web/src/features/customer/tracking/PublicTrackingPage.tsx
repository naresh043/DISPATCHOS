import {
  CheckCircle2,
  Clock,
  Copy,
  Crosshair,
  Gauge,
  MapPin,
  Radio,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Alert } from '@/shared/components/feedback/Alert';
import { Skeleton } from '@/shared/components/feedback/Skeleton';
import {
  LeafletMap,
  type MapMarkerItem,
  type MapPolylineItem,
} from '@/shared/components/maps/LeafletMap';
import { Badge } from '@/shared/components/ui/Badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/Card';
import { normalizeApiError } from '@/shared/api/baseApi';
import { useGetPublicTrackingQuery } from '@/shared/api/deliveryApi';
import { useGetPublicTrackingRouteQuery } from '@/shared/api/trackingApi';
import { useSocket } from '@/shared/hooks/useSocket';
import { cn } from '@/shared/utils/cn';

const MILESTONE_STEPS = [
  { key: 'QUEUED', label: 'Queued' },
  { key: 'ASSIGNED', label: 'Assigned' },
  { key: 'PICKED_UP', label: 'Picked Up' },
  { key: 'IN_TRANSIT', label: 'In Transit' },
  { key: 'ARRIVED', label: 'Arrived' },
  { key: 'DELIVERED', label: 'Delivered' },
] as const;

const STATUS_PROGRESS_RANK: Record<string, number> = {
  CREATED: 0,
  QUEUED: 0,
  ASSIGNED: 1,
  PICKUP_EN_ROUTE: 1,
  PICKED_UP: 2,
  IN_TRANSIT: 3,
  ARRIVED: 4,
  DELIVERED: 5,
};

interface LiveRiderState {
  lat: number;
  lng: number;
  heading: number;
  speedKmh: number;
  etaMinutes: number | null;
  updatedAt: string;
}

export function PublicTrackingPage() {
  const { trackingToken = '' } = useParams();
  const { data, isLoading, error, refetch } = useGetPublicTrackingQuery(
    trackingToken,
    {
      skip: !trackingToken,
      pollingInterval: 15_000,
    }
  );
  const { data: routeData } = useGetPublicTrackingRouteQuery(trackingToken, {
    skip: !trackingToken,
  });

  const { socket, status: socketStatus } = useSocket({
    trackingToken,
    enabled: Boolean(trackingToken && data),
  });

  const [liveRider, setLiveRider] = useState<LiveRiderState | null>(null);
  const [liveTrail, setLiveTrail] = useState<[number, number][]>([]);
  const [recenterTick, setRecenterTick] = useState(0);
  const [copied, setCopied] = useState(false);

  // Hydrate initial location & breadcrumb trail from route endpoint
  useEffect(() => {
    if (!routeData) return;
    if (routeData.latestLocation) {
      setLiveRider((prev) => prev ?? routeData.latestLocation);
    }
    if (Array.isArray(routeData.trail) && routeData.trail.length > 0) {
      setLiveTrail(routeData.trail.map((p) => [p.lat, p.lng]));
    }
  }, [routeData]);

  // Listen for live Socket.IO updates (zero-PII sanitized events only)
  useEffect(() => {
    if (!socket) return undefined;

    const onLocationUpdated = (payload: LiveRiderState) => {
      if (
        typeof payload?.lat !== 'number' ||
        typeof payload?.lng !== 'number'
      ) {
        return;
      }
      setLiveRider(payload);
      setLiveTrail((prev) => {
        const last = prev[prev.length - 1];
        if (
          last &&
          Math.abs(last[0] - payload.lat) < 0.00005 &&
          Math.abs(last[1] - payload.lng) < 0.00005
        ) {
          return prev;
        }
        return [...prev.slice(-119), [payload.lat, payload.lng]];
      });
    };

    const onStatusUpdated = () => {
      void refetch();
    };

    socket.on('driver:location-updated', onLocationUpdated);
    socket.on('delivery:status-updated', onStatusUpdated);

    return () => {
      socket.off('driver:location-updated', onLocationUpdated);
      socket.off('delivery:status-updated', onStatusUpdated);
    };
  }, [socket, refetch]);

  const activeEta = liveRider?.etaMinutes ?? data?.estimatedMinutes ?? 0;
  const activeRank = data ? STATUS_PROGRESS_RANK[data.deliveryStatus] ?? 0 : 0;

  const isTerminal =
    data?.deliveryStatus === 'DELIVERED' ||
    data?.deliveryStatus === 'CANCELLED' ||
    data?.deliveryStatus === 'FAILED' ||
    data?.deliveryStatus === 'RETURNED';

  const riderCoords =
    liveRider ??
    (data?.driverSummary?.currentLocation
      ? {
          lat: data.driverSummary.currentLocation.coordinates[1],
          lng: data.driverSummary.currentLocation.coordinates[0],
          heading: 0,
          speedKmh: 0,
          etaMinutes: data.estimatedMinutes,
          updatedAt: data.slaDeadlineAt,
        }
      : null);

  const mapMarkers: MapMarkerItem[] = useMemo(() => {
    if (!data) return [];
    const list: MapMarkerItem[] = [
      {
        id: 't-pick',
        lat: data.pickupSummary.location.coordinates[1],
        lng: data.pickupSummary.location.coordinates[0],
        label: `Pickup: ${data.pickupSummary.address}`,
        color: '#4f46e5',
        kind: 'pickup',
      },
      {
        id: 't-drop',
        lat: data.dropoffSummary.location.coordinates[1],
        lng: data.dropoffSummary.location.coordinates[0],
        label: `Drop-off: ${data.dropoffSummary.address}`,
        color: '#059669',
        kind: 'dropoff',
      },
    ];
    if (riderCoords && !isTerminal) {
      list.push({
        id: 't-driver',
        lat: riderCoords.lat,
        lng: riderCoords.lng,
        label: `${data.driverSummary?.firstName ?? 'Rider'}${
          riderCoords.speedKmh > 0 ? ` · ${Math.round(riderCoords.speedKmh)} km/h` : ''
        }`,
        color: '#10b981',
        kind: 'driver',
        heading: riderCoords.heading,
        live: socketStatus === 'connected' || Boolean(liveRider),
      });
    }
    return list;
  }, [data, riderCoords, isTerminal, socketStatus, liveRider]);

  const mapPolylines: MapPolylineItem[] = useMemo(() => {
    const lines: MapPolylineItem[] = [];
    if (routeData?.routePolyline && routeData.routePolyline.length >= 2) {
      lines.push({
        id: 'planned-route',
        points: routeData.routePolyline.map(([lng, lat]) => [lat, lng]),
        color: '#6366f1',
        weight: 4,
        opacity: 0.72,
        dashArray: routeData.routeSource === 'osrm' ? undefined : '7 8',
        animated: routeData.routeSource !== 'osrm' && !isTerminal,
        label:
          routeData.routeSource === 'osrm'
            ? 'OSRM road route'
            : 'Estimated route',
      });
    }
    if (liveTrail.length >= 2) {
      lines.push({
        id: 'driven-trail',
        points: liveTrail,
        color: '#10b981',
        weight: 5,
        opacity: 0.95,
        label: 'Live rider trail',
      });
    }
    return lines;
  }, [routeData, liveTrail]);

  const handleCopyToken = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2_000);
    } catch {
      // Clipboard blocked in non-HTTPS environments
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-36 w-full rounded-3xl" />
          <Skeleton className="h-[380px] w-full rounded-2xl" />
        </div>
      ) : error || !data ? (
        <Alert variant="danger" title="Tracking link unavailable">
          {error ? normalizeApiError(error).message : 'Tracking token not found.'}
        </Alert>
      ) : (
        <>
          {/* Atmospheric Live Tracking Hero */}
          <section className="auth-showcase relative overflow-hidden rounded-3xl p-5 text-white shadow-[var(--shadow-md)] sm:p-7">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-emerald-200 backdrop-blur-sm">
                    <Radio
                      className={cn(
                        'h-3 w-3',
                        socketStatus === 'connected' && 'animate-pulse'
                      )}
                      aria-hidden="true"
                    />
                    {socketStatus === 'connected'
                      ? 'Live Socket.IO'
                      : 'Auto-Refresh'}
                  </span>
                  <span className="text-[11px] font-semibold uppercase tracking-widest text-indigo-200">
                    {data.organizationName}
                  </span>
                </div>
                <h1 className="font-[family-name:var(--font-display)] text-[clamp(1.5rem,1.2rem+1.2vw,2.2rem)] font-extrabold tracking-tight">
                  {data.deliveryStatus.replace(/_/g, ' ')}
                </h1>
                <button
                  type="button"
                  onClick={() => void handleCopyToken()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1 font-mono text-xs text-slate-200 transition-colors hover:bg-white/20"
                >
                  <span>TRK-{data.trackingToken.slice(0, 10).toUpperCase()}</span>
                  <Copy className="h-3 w-3" aria-hidden="true" />
                  {copied ? (
                    <span className="font-sans text-[10px] text-emerald-300">
                      Copied
                    </span>
                  ) : null}
                </button>
              </div>

              <div className="flex shrink-0 flex-col items-start rounded-2xl border border-white/15 bg-black/25 px-5 py-3 backdrop-blur-md sm:items-end">
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-300">
                  {isTerminal ? 'Final Status' : 'Estimated Arrival'}
                </p>
                <p className="mt-0.5 flex items-center gap-1.5 tabular-nums font-[family-name:var(--font-display)] text-2xl font-extrabold text-white">
                  <Clock className="h-5 w-5 text-emerald-400" aria-hidden="true" />
                  <span>{isTerminal ? data.deliveryStatus : `${activeEta} min`}</span>
                </p>
                <p className="text-[10px] text-slate-300">
                  SLA:{' '}
                  {new Date(data.slaDeadlineAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </p>
              </div>
            </div>

            {/* Horizontal Live Progress Stepper */}
            {data.deliveryStatus !== 'CANCELLED' &&
            data.deliveryStatus !== 'FAILED' ? (
              <div className="mt-6 grid grid-cols-3 gap-x-2 gap-y-2.5 sm:grid-cols-6 sm:gap-2">
                {MILESTONE_STEPS.map((step, idx) => {
                  const done = idx <= activeRank;
                  const current = idx === activeRank;
                  return (
                    <div key={step.key} className="space-y-1.5">
                      <div
                        className={cn(
                          'h-1.5 rounded-full transition-all duration-500',
                          done
                            ? current
                              ? 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.7)]'
                              : 'bg-indigo-300'
                            : 'bg-white/20'
                        )}
                      />
                      <p
                        className={cn(
                          'truncate text-[9px] font-semibold uppercase tracking-wide sm:text-[10px]',
                          done ? 'text-white' : 'text-slate-400'
                        )}
                      >
                        {step.label}
                      </p>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </section>

          {/* Interactive Live Map with Floating Glassmorphic HUD */}
          <Card className="overflow-hidden">
            <CardContent className="relative p-2.5 sm:p-3.5">
              <LeafletMap
                center={[
                  riderCoords?.lat ?? data.pickupSummary.location.coordinates[1],
                  riderCoords?.lng ?? data.pickupSummary.location.coordinates[0],
                ]}
                zoom={13}
                markers={mapMarkers}
                polylines={mapPolylines}
                fitBoundsKey={`${data.trackingToken}-${recenterTick}`}
                className="h-[340px] sm:h-[430px]"
                ariaLabel="Live delivery route and rider location map"
              />

              {/* Top-right floating telemetry HUD */}
              <div className="pointer-events-none absolute top-5 right-5 z-[400] flex flex-col items-end gap-2">
                {riderCoords && !isTerminal ? (
                  <div className="flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/92 px-3 py-1.5 text-xs font-semibold shadow-[var(--shadow-sm)] backdrop-blur-md">
                    <Gauge className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                    <span className="tabular-nums">
                      {Math.round(riderCoords.speedKmh)} km/h
                    </span>
                  </div>
                ) : null}
                <button
                  type="button"
                  onClick={() => setRecenterTick((t) => t + 1)}
                  className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/92 px-3 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] shadow-[var(--shadow-sm)] backdrop-blur-md transition-colors hover:bg-[var(--bg-muted)]"
                >
                  <Crosshair className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>Fit Route</span>
                </button>
              </div>
            </CardContent>
          </Card>

          {/* Driver Card & Route Addresses */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            <Card className="p-5 md:col-span-7">
              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-extrabold text-white">
                    P
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      Pickup Location
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-[var(--text-primary)]">
                      {data.pickupSummary.address}
                    </p>
                  </div>
                </div>
                <div className="ml-3.5 h-5 border-l-2 border-dashed border-[var(--border-strong)]" />
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-extrabold text-white">
                    D
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      Drop-off Destination
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-[var(--text-primary)]">
                      {data.dropoffSummary.address}
                    </p>
                  </div>
                </div>
              </div>
            </Card>

            <Card className="flex flex-col justify-between p-5 md:col-span-5">
              {data.driverSummary ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-[var(--shadow-sm)]">
                      <Truck className="h-5.5 w-5.5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                        {data.driverSummary.firstName}
                      </p>
                      <p className="truncate text-xs text-[var(--text-muted)]">
                        {data.driverSummary.vehicleType ?? 'Delivery Partner'} ·{' '}
                        {data.driverSummary.maskedPhone}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="success">
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Privacy Protected</span>
                    </Badge>
                    {liveRider ? (
                      <Badge variant="info">
                        <MapPin className="h-3 w-3" aria-hidden="true" />
                        <span>Live GPS Active</span>
                      </Badge>
                    ) : null}
                  </div>
                </div>
              ) : (
                <div className="flex h-full flex-col items-start justify-center gap-2 text-xs text-[var(--text-muted)]">
                  <CheckCircle2 className="h-5 w-5 text-indigo-500" aria-hidden="true" />
                  <p className="font-semibold text-[var(--text-primary)]">
                    Matching your delivery partner
                  </p>
                  <p>Live rider telemetry appears automatically once assigned.</p>
                </div>
              )}
            </Card>
          </div>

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
