import {
  DRIVER_AVAILABILITY_STATUSES,
  FAILURE_REASON_CODES,
  computeBearingDegrees,
  interpolateRoutePolyline,
  type DeliveryDto,
  type DeliveryStatus,
  type DriverAvailabilityStatus,
  type FailureReasonCode,
  type UpdateDeliveryStatusInput,
} from '@dispatchos/shared';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BellRing,
  Bike,
  CheckCircle2,
  Clock,
  Gauge,
  LocateFixed,
  MapPin,
  Navigation,
  Package,
  Play,
  Power,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Square,
  XCircle,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Alert } from '@/shared/components/feedback/Alert';
import { Skeleton } from '@/shared/components/feedback/Skeleton';
import {
  LeafletMap,
  type MapMarkerItem,
  type MapPolylineItem,
} from '@/shared/components/maps/LeafletMap';
import { Badge } from '@/shared/components/ui/Badge';
import { Button } from '@/shared/components/ui/Button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/Card';
import { Dialog } from '@/shared/components/ui/Dialog';
import { pushToast } from '@/shared/notifications/toastSlice';
import { normalizeApiError } from '@/shared/api/baseApi';
import { useUpdateDeliveryStatusMutation } from '@/shared/api/deliveryApi';
import {
  useAcceptOfferMutation,
  useGetMyDriverAssignmentsQuery,
  useRejectOfferMutation,
} from '@/shared/api/dispatchApi';
import {
  useGetMyDriverProfileQuery,
  useUpdateMyAvailabilityMutation,
} from '@/shared/api/fleetApi';
import { usePostLocationPingMutation } from '@/shared/api/trackingApi';
import { useFailDeliveryMutation } from '@/shared/api/podApi';
import { useSocket } from '@/shared/hooks/useSocket';
import { cn } from '@/shared/utils/cn';
import { PodCompletionSheet } from './PodCompletionSheet';

const OFFER_TTL_MS = 45_000;

const STATUS_OPTIONS: Array<{
  value: DriverAvailabilityStatus;
  label: string;
  description: string;
}> = [
  {
    value: DRIVER_AVAILABILITY_STATUSES.AVAILABLE,
    label: 'Available',
    description: 'Online & ready for dispatch offers',
  },
  {
    value: DRIVER_AVAILABILITY_STATUSES.ON_BREAK,
    label: 'On Break',
    description: 'Paused temporarily',
  },
  {
    value: DRIVER_AVAILABILITY_STATUSES.OFFLINE,
    label: 'Offline',
    description: 'Not accepting deliveries',
  },
];

const NEXT_DRIVER_STEP: Partial<
  Record<
    DeliveryStatus,
    { toStatus: UpdateDeliveryStatusInput['toStatus']; label: string }
  >
> = {
  ASSIGNED: { toStatus: 'PICKUP_EN_ROUTE', label: 'Head to Pickup' },
  PICKUP_EN_ROUTE: { toStatus: 'PICKED_UP', label: 'Confirm Picked Up' },
  PICKED_UP: { toStatus: 'IN_TRANSIT', label: 'Start Transit' },
  IN_TRANSIT: { toStatus: 'ARRIVED', label: 'Mark Arrived' },
};

function formatOfferCountdown(expiresAtIso: string, nowMs: number) {
  const remainingMs = Math.max(0, new Date(expiresAtIso).getTime() - nowMs);
  const secondsLeft = Math.ceil(remainingMs / 1000);
  const pct = Math.max(0, Math.min(100, (remainingMs / OFFER_TTL_MS) * 100));
  return {
    secondsLeft,
    label: `00:${String(secondsLeft).padStart(2, '0')}`,
    pct,
  };
}

export function DriverPortalPage() {
  const dispatch = useAppDispatch();
  const session = useAppSelector((state) => state.auth.session);
  const accessToken = useAppSelector((state) => state.auth.accessToken);
  const { data: profile, isLoading, error } = useGetMyDriverProfileQuery();
  const { data: assignments, refetch: refetchAssignments } =
    useGetMyDriverAssignmentsQuery(undefined, {
      skip: !profile,
      pollingInterval: 4_000,
    });

  const { socket, status: socketStatus } = useSocket({
    token: accessToken,
    organizationId: session?.activeOrganizationId,
    enabled: Boolean(accessToken && profile),
  });

  const [updateAvailability, { isLoading: isUpdating, error: updateError }] =
    useUpdateMyAvailabilityMutation();
  const [acceptOffer, { isLoading: isAccepting }] = useAcceptOfferMutation();
  const [rejectOffer, { isLoading: isRejecting, error: rejectError }] =
    useRejectOfferMutation();
  const [updateDeliveryStatus, { isLoading: isAdvancing }] =
    useUpdateDeliveryStatusMutation();
  const [failDelivery, { isLoading: isFailing, error: failError }] =
    useFailDeliveryMutation();
  const [postLocationPing] = usePostLocationPingMutation();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [rejectTargetId, setRejectTargetId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [podTarget, setPodTarget] = useState<DeliveryDto | null>(null);
  const [failTarget, setFailTarget] = useState<DeliveryDto | null>(null);
  const [failureReason, setFailureReason] = useState<FailureReasonCode>(
    FAILURE_REASON_CODES.CUSTOMER_UNAVAILABLE
  );
  const [failureNotes, setFailureNotes] = useState('');

  // Live GPS & Zero-Hardware Route Simulator state
  const [gpsMode, setGpsMode] = useState<'off' | 'device' | 'simulate'>('off');
  const [simProgressPct, setSimProgressPct] = useState(0);
  const [telemetry, setTelemetry] = useState<{
    lat: number;
    lng: number;
    heading: number;
    speedKmh: number;
    via: 'ws' | 'http';
    at: string;
  } | null>(null);
  const simTimerRef = useRef<number | null>(null);
  const geoWatchRef = useRef<number | null>(null);

  const pendingOffers = Array.isArray(assignments?.pendingOffers)
    ? assignments.pendingOffers
    : [];
  const activeDeliveries = Array.isArray(assignments?.activeDeliveries)
    ? assignments.activeDeliveries
    : [];
  const recentAssignments = Array.isArray(assignments?.recentAssignments)
    ? assignments.recentAssignments
    : [];

  useEffect(() => {
    if (pendingOffers.length === 0) return undefined;
    const id = window.setInterval(() => setNowMs(Date.now()), 1_000);
    return () => window.clearInterval(id);
  }, [pendingOffers.length]);

  // Listen for instant Socket.IO offer notifications
  useEffect(() => {
    if (!socket) return undefined;
    const onOfferEvent = () => void refetchAssignments();
    socket.on('dispatch:offer', onOfferEvent);
    socket.on('dispatch:offer-expired', onOfferEvent);
    return () => {
      socket.off('dispatch:offer', onOfferEvent);
      socket.off('dispatch:offer-expired', onOfferEvent);
    };
  }, [socket, refetchAssignments]);

  const stopGpsStreams = useCallback(() => {
    if (simTimerRef.current !== null) {
      window.clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
    if (
      geoWatchRef.current !== null &&
      typeof navigator !== 'undefined' &&
      navigator.geolocation
    ) {
      navigator.geolocation.clearWatch(geoWatchRef.current);
      geoWatchRef.current = null;
    }
    setGpsMode('off');
  }, []);

  useEffect(() => stopGpsStreams, [stopGpsStreams]);

  const emitGpsPing = useCallback(
    async (ping: {
      deliveryId: string | null;
      lat: number;
      lng: number;
      heading: number;
      speedKmh: number;
    }) => {
      const payload = {
        ...ping,
        timestamp: new Date().toISOString(),
      };

      if (socket && socketStatus === 'connected') {
        socket.emit('driver:ping', payload);
        setTelemetry({
          lat: ping.lat,
          lng: ping.lng,
          heading: ping.heading,
          speedKmh: ping.speedKmh,
          via: 'ws',
          at: new Date().toLocaleTimeString(),
        });
        return;
      }

      try {
        await postLocationPing(payload).unwrap();
        setTelemetry({
          lat: ping.lat,
          lng: ping.lng,
          heading: ping.heading,
          speedKmh: ping.speedKmh,
          via: 'http',
          at: new Date().toLocaleTimeString(),
        });
      } catch {
        // Non-blocking telemetry warning ignored during rapid simulation ticks
      }
    },
    [socket, socketStatus, postLocationPing]
  );

  const primaryDelivery = activeDeliveries[0] ?? null;

  const handleToggleDeviceGps = () => {
    if (gpsMode === 'device') {
      stopGpsStreams();
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      dispatch(
        pushToast({
          title: 'Browser GPS unavailable',
          description: 'Use Simulate Route Movement to test live tracking from a laptop.',
          variant: 'warning',
        })
      );
      return;
    }
    stopGpsStreams();
    setGpsMode('device');
    geoWatchRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        void emitGpsPing({
          deliveryId: primaryDelivery?.id ?? null,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          heading: pos.coords.heading ?? 0,
          speedKmh: pos.coords.speed ? Math.max(0, pos.coords.speed * 3.6) : 0,
        });
      },
      () => {
        stopGpsStreams();
        dispatch(
          pushToast({
            title: 'Location permission denied',
            description: 'Try Simulate Route Movement instead.',
            variant: 'warning',
          })
        );
      },
      { enableHighAccuracy: true, maximumAge: 5_000 }
    );
  };

  const handleToggleRouteSimulation = () => {
    if (gpsMode === 'simulate') {
      stopGpsStreams();
      return;
    }
    stopGpsStreams();

    const start: [number, number] = primaryDelivery
      ? primaryDelivery.pickup.location.coordinates
      : profile?.currentLocation.coordinates ?? [77.6408, 12.9784];
    const end: [number, number] = primaryDelivery
      ? primaryDelivery.dropoff.location.coordinates
      : [start[0] - 0.016, start[1] - 0.025];

    const waypoints = interpolateRoutePolyline(start, end, 20);
    let idx = 0;
    setGpsMode('simulate');
    setSimProgressPct(0);

    const step = () => {
      const curr = waypoints[idx];
      const next = waypoints[Math.min(idx + 1, waypoints.length - 1)];
      if (!curr || !next) {
        stopGpsStreams();
        return;
      }
      const heading = computeBearingDegrees(curr, next);
      const speedKmh = idx >= waypoints.length - 1 ? 0 : 28 + (idx % 4) * 3;
      void emitGpsPing({
        deliveryId: primaryDelivery?.id ?? null,
        lat: curr[1],
        lng: curr[0],
        heading,
        speedKmh,
      });
      setSimProgressPct(Math.round((idx / (waypoints.length - 1)) * 100));

      if (idx >= waypoints.length - 1) {
        stopGpsStreams();
        dispatch(
          pushToast({
            title: 'Simulated route complete',
            description: 'Rider reached the drop-off pin! You can now mark Arrived.',
            variant: 'success',
          })
        );
        return;
      }
      idx += 1;
    };

    step();
    simTimerRef.current = window.setInterval(step, 2_500);
  };

  const simMarkers: MapMarkerItem[] = useMemo(() => {
    const list: MapMarkerItem[] = [];
    if (primaryDelivery) {
      list.push(
        {
          id: 'drv-pick',
          lat: primaryDelivery.pickup.location.coordinates[1],
          lng: primaryDelivery.pickup.location.coordinates[0],
          label: 'Pickup',
          color: '#4f46e5',
          kind: 'pickup',
        },
        {
          id: 'drv-drop',
          lat: primaryDelivery.dropoff.location.coordinates[1],
          lng: primaryDelivery.dropoff.location.coordinates[0],
          label: 'Drop-off',
          color: '#059669',
          kind: 'dropoff',
        }
      );
    }
    const lat = telemetry?.lat ?? profile?.currentLocation.coordinates[1];
    const lng = telemetry?.lng ?? profile?.currentLocation.coordinates[0];
    if (typeof lat === 'number' && typeof lng === 'number') {
      list.push({
        id: 'drv-self',
        lat,
        lng,
        heading: telemetry?.heading ?? 0,
        live: gpsMode !== 'off',
        kind: 'driver',
        label: 'You',
        color: '#10b981',
      });
    }
    return list;
  }, [primaryDelivery, telemetry, profile, gpsMode]);

  const simPolylines: MapPolylineItem[] = useMemo(() => {
    if (!primaryDelivery) return [];
    const pts = interpolateRoutePolyline(
      primaryDelivery.pickup.location.coordinates,
      primaryDelivery.dropoff.location.coordinates,
      18
    );
    return [
      {
        id: 'drv-route',
        points: pts.map(([lng, lat]) => [lat, lng]),
        color: '#6366f1',
        weight: 3.5,
        dashArray: '6 6',
      },
    ];
  }, [primaryDelivery]);

  const handleSetStatus = async (status: DriverAvailabilityStatus) => {
    try {
      await updateAvailability({ availabilityStatus: status }).unwrap();
      dispatch(
        pushToast({ title: `Status updated to ${status}`, variant: 'success' })
      );
    } catch {
      // Displayed inline
    }
  };

  const handleAccept = async (assignmentId: string) => {
    try {
      await acceptOffer({ assignmentId }).unwrap();
      dispatch(
        pushToast({
          title: 'Offer accepted!',
          description: 'Delivery added to your active run.',
          variant: 'success',
        })
      );
    } catch (err) {
      dispatch(
        pushToast({
          title: 'Could not accept offer',
          description: normalizeApiError(err).message,
          variant: 'danger',
        })
      );
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectTargetId || rejectionReason.trim().length < 3) return;
    try {
      const res = await rejectOffer({
        assignmentId: rejectTargetId,
        rejectionReason: rejectionReason.trim(),
      }).unwrap();
      dispatch(
        pushToast({
          title: 'Offer rejected',
          description: res.cascadedOffer
            ? 'Re-offered automatically to the next eligible rider.'
            : 'Returned to dispatch queue.',
          variant: 'info',
        })
      );
      setRejectTargetId(null);
      setRejectionReason('');
    } catch {
      // Shown inside dialog
    }
  };

  const handleAdvanceDelivery = async (
    deliveryId: string,
    toStatus: UpdateDeliveryStatusInput['toStatus']
  ) => {
    try {
      await updateDeliveryStatus({
        id: deliveryId,
        body: { toStatus },
      }).unwrap();
      dispatch(
        pushToast({
          title: `Updated to ${toStatus.replace(/_/g, ' ')}`,
          variant: 'success',
        })
      );
    } catch (err) {
      dispatch(
        pushToast({
          title: 'Status update failed',
          description: normalizeApiError(err).message,
          variant: 'danger',
        })
      );
    }
  };

  const handleConfirmFail = async () => {
    if (!failTarget) return;
    try {
      const coords: [number, number] = telemetry
        ? [telemetry.lng, telemetry.lat]
        : profile?.currentLocation.coordinates ?? failTarget.dropoff.location.coordinates;
      await failDelivery({
        deliveryId: failTarget.id,
        body: {
          failureReason,
          ...(failureNotes.trim().length >= 3
            ? { notes: failureNotes.trim() }
            : {}),
          location: { type: 'Point', coordinates: coords },
        },
      }).unwrap();
      dispatch(
        pushToast({
          title: 'Delivery marked as FAILED',
          description: `Logged reason: ${failureReason.replace(/_/g, ' ')}.`,
          variant: 'warning',
        })
      );
      setFailTarget(null);
      setFailureNotes('');
    } catch {
      // Displayed inside modal
    }
  };

  const isAvailable = profile?.availabilityStatus === 'AVAILABLE';

  return (
    <div className="mx-auto max-w-md space-y-5">
      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-40 w-full rounded-3xl" />
          <Skeleton className="h-56 w-full rounded-2xl" />
        </div>
      ) : error ? (
        <Alert variant="danger">{normalizeApiError(error).message}</Alert>
      ) : profile ? (
        <>
          {/* Rider Duty Status Hero Card (Quick-Commerce App Feel) */}
          <section
            className={cn(
              'relative overflow-hidden rounded-3xl p-6 text-white shadow-[var(--shadow-md)] transition-all duration-300',
              isAvailable
                ? 'bg-gradient-to-br from-emerald-600 via-teal-600 to-emerald-700'
                : profile.availabilityStatus === 'ON_BREAK'
                  ? 'bg-gradient-to-br from-amber-500 via-orange-500 to-amber-600'
                  : 'auth-showcase'
            )}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-widest text-white/80">
                  Rider Shift Console
                </p>
                <h1 className="font-[family-name:var(--font-display)] text-2xl font-extrabold tracking-tight">
                  {isAvailable
                    ? 'You are Online'
                    : profile.availabilityStatus === 'ON_BREAK'
                      ? 'Taking a Break'
                      : 'Shift Offline'}
                </h1>
                <p className="text-xs text-white/85">
                  {profile.isVerified
                    ? 'Verified partner · Ready for live shifts'
                    : 'Verification pending · Contact hub manager'}
                </p>
              </div>
              <Badge className="border-white/30 bg-white/20 text-white backdrop-blur-sm">
                <span
                  className={cn(
                    'h-1.5 w-1.5 rounded-full bg-white',
                    isAvailable && 'status-pulse-dot'
                  )}
                  aria-hidden="true"
                />
                {profile.availabilityStatus}
              </Badge>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-2.5 rounded-2xl bg-black/15 p-3 text-center backdrop-blur-sm">
              <div>
                <p className="tabular-nums font-[family-name:var(--font-display)] text-lg font-extrabold">
                  {profile.totalDeliveries}
                </p>
                <p className="text-[10px] font-medium uppercase tracking-wider text-white/80">
                  Delivered
                </p>
              </div>
              <div className="border-x border-white/20">
                <p className="tabular-nums font-[family-name:var(--font-display)] text-lg font-extrabold">
                  {(profile.reliabilityScore * 100).toFixed(0)}%
                </p>
                <p className="text-[10px] font-medium uppercase tracking-wider text-white/80">
                  Score
                </p>
              </div>
              <div>
                <p className="tabular-nums font-[family-name:var(--font-display)] text-lg font-extrabold">
                  {profile.activeDeliveryCount}/{profile.maxConcurrentDeliveries}
                </p>
                <p className="text-[10px] font-medium uppercase tracking-wider text-white/80">
                  Load
                </p>
              </div>
            </div>
          </section>

          {/* INCOMING 45s DISPATCH OFFERS */}
          {pendingOffers.length > 0 ? (
            <section aria-label="Incoming dispatch offers" className="space-y-3">
              {pendingOffers.map(({ assignment, delivery }) => {
                const countdown = formatOfferCountdown(
                  assignment.expiresAt,
                  nowMs
                );
                const urgent = countdown.secondsLeft <= 15;
                return (
                  <Card
                    key={assignment.id}
                    className={cn(
                      'overflow-hidden border-2 shadow-[var(--shadow-md)]',
                      urgent
                        ? 'border-rose-500/70'
                        : 'border-[var(--accent-primary)]/70'
                    )}
                  >
                    <div
                      className={cn(
                        'flex items-center justify-between gap-2 px-4 py-2.5 text-white',
                        urgent
                          ? 'bg-gradient-to-r from-rose-600 to-orange-600'
                          : 'bg-gradient-to-r from-indigo-600 to-violet-600'
                      )}
                    >
                      <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider">
                        <BellRing className="h-4 w-4 animate-pulse" aria-hidden="true" />
                        Incoming Offer #{assignment.attemptNumber}
                      </span>
                      <span className="tabular-nums rounded-full bg-black/25 px-2.5 py-0.5 font-mono text-xs font-extrabold">
                        {countdown.label}
                      </span>
                    </div>

                    <div className="h-1.5 w-full bg-[var(--bg-muted)]">
                      <div
                        className={cn(
                          'h-full transition-all duration-500',
                          urgent ? 'bg-rose-500' : 'bg-indigo-500'
                        )}
                        style={{ width: `${countdown.pct}%` }}
                      />
                    </div>

                    <CardContent className="space-y-3.5 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <Badge
                            variant={
                              delivery.package.priority === 'EXPRESS'
                                ? 'warning'
                                : 'info'
                            }
                          >
                            {delivery.package.priority === 'EXPRESS' ? (
                              <Zap className="h-3 w-3" aria-hidden="true" />
                            ) : null}
                            {delivery.package.priority}
                          </Badge>
                          <Badge variant="neutral">{delivery.paymentMethod}</Badge>
                        </div>
                        {assignment.scoreBreakdown ? (
                          <Badge variant="success">
                            Match {Math.round(assignment.scoreBreakdown.total * 100)}%
                          </Badge>
                        ) : null}
                      </div>

                      <div>
                        <p className="text-sm font-bold text-[var(--text-primary)]">
                          {delivery.package.description}
                        </p>
                        <p className="text-xs text-[var(--text-muted)]">
                          {delivery.package.weightKg} kg ·{' '}
                          {delivery.pricing.distanceKm} km · Est.{' '}
                          {delivery.pricing.estimatedMinutes} min
                        </p>
                      </div>

                      <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 p-3 text-xs">
                        <div className="flex items-start gap-2">
                          <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-indigo-500" />
                          <div className="min-w-0">
                            <p className="font-semibold uppercase tracking-wide text-[10px] text-[var(--text-muted)]">
                              Pickup · {delivery.pickup.contactName}
                            </p>
                            <p className="text-[var(--text-primary)]">
                              {delivery.pickup.address}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-start gap-2 border-t border-[var(--border-subtle)]/70 pt-2">
                          <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                          <div className="min-w-0">
                            <p className="font-semibold uppercase tracking-wide text-[10px] text-[var(--text-muted)]">
                              Drop-off · {delivery.dropoff.contactName}
                            </p>
                            <p className="text-[var(--text-primary)]">
                              {delivery.dropoff.address}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <Button
                          variant="outline"
                          className="min-h-12 border-rose-500/40 text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
                          disabled={isAccepting || isRejecting}
                          onClick={() => setRejectTargetId(assignment.id)}
                        >
                          <XCircle className="h-4 w-4" aria-hidden="true" />
                          <span>Reject</span>
                        </Button>
                        <Button
                          variant="primary"
                          className="min-h-12 bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-600"
                          isLoading={isAccepting}
                          disabled={isRejecting}
                          onClick={() => void handleAccept(assignment.id)}
                        >
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          <span>Accept Offer</span>
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </section>
          ) : null}

          {/* ACTIVE ASSIGNED DELIVERIES */}
          {activeDeliveries.length > 0 ? (
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle as="h2">Active Deliveries</CardTitle>
                  <Badge variant="success">{activeDeliveries.length}</Badge>
                </div>
                <CardDescription>
                  Update trip milestones as you complete each stop.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {activeDeliveries.map((del) => {
                  const nextStep = NEXT_DRIVER_STEP[del.deliveryStatus];
                  return (
                    <div
                      key={del.id}
                      className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]/35 p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold">
                          {del.externalReferenceId ?? del.trackingToken.slice(0, 10)}
                        </span>
                        <Badge variant="info">
                          {del.deliveryStatus.replace(/_/g, ' ')}
                        </Badge>
                      </div>
                      <p className="text-xs font-semibold">{del.package.description}</p>
                      <div className="space-y-1 text-[11px] text-[var(--text-secondary)]">
                        <p className="flex items-center gap-1.5">
                          <Navigation className="h-3 w-3 shrink-0 text-indigo-500" />
                          <span className="truncate">{del.pickup.address}</span>
                        </p>
                        <p className="flex items-center gap-1.5">
                          <MapPin className="h-3 w-3 shrink-0 text-emerald-500" />
                          <span className="truncate">{del.dropoff.address}</span>
                        </p>
                      </div>
                      {nextStep ? (
                        <Button
                          className="min-h-11 w-full"
                          size="sm"
                          isLoading={isAdvancing}
                          onClick={() =>
                            void handleAdvanceDelivery(del.id, nextStep.toStatus)
                          }
                        >
                          <span>{nextStep.label}</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      ) : del.deliveryStatus === 'ARRIVED' ? (
                        <Button
                          className="min-h-11 w-full bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-600"
                          size="sm"
                          onClick={() => setPodTarget(del)}
                        >
                          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                          <span>Complete POD (OTP / Photo)</span>
                        </Button>
                      ) : null}

                      {['PICKUP_EN_ROUTE', 'PICKED_UP', 'IN_TRANSIT', 'ARRIVED'].includes(
                        del.deliveryStatus
                      ) ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="w-full text-rose-600 hover:bg-rose-500/10 hover:text-rose-700 dark:text-rose-400"
                          onClick={() => {
                            setFailTarget(del);
                            setFailureReason(
                              FAILURE_REASON_CODES.CUSTOMER_UNAVAILABLE
                            );
                            setFailureNotes('');
                          }}
                        >
                          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Report Delivery Issue</span>
                        </Button>
                      ) : null}
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          ) : null}

          {/* LIVE GPS BROADCASTER & ROUTE SIMULATOR */}
          {isAvailable || activeDeliveries.length > 0 ? (
            <Card className="overflow-hidden">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle as="h2" className="flex items-center gap-2">
                    <Radio
                      className={cn(
                        'h-4 w-4',
                        gpsMode !== 'off'
                          ? 'animate-pulse text-emerald-500'
                          : 'text-[var(--text-muted)]'
                      )}
                      aria-hidden="true"
                    />
                    <span>Live GPS Broadcaster</span>
                  </CardTitle>
                  <Badge variant={socketStatus === 'connected' ? 'success' : 'neutral'}>
                    {socketStatus === 'connected' ? 'WS Live' : 'HTTP Sync'}
                  </Badge>
                </div>
                <CardDescription>
                  Stream real device GPS or simulate route movement to test live tracking without mobile hardware.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    size="sm"
                    variant={gpsMode === 'device' ? 'danger' : 'outline'}
                    onClick={handleToggleDeviceGps}
                    className="min-h-10"
                  >
                    {gpsMode === 'device' ? (
                      <Square className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{gpsMode === 'device' ? 'Stop GPS' : 'Device GPS'}</span>
                  </Button>
                  <Button
                    size="sm"
                    variant={gpsMode === 'simulate' ? 'danger' : 'primary'}
                    onClick={handleToggleRouteSimulation}
                    className="min-h-10"
                  >
                    {gpsMode === 'simulate' ? (
                      <Square className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {gpsMode === 'simulate'
                        ? 'Stop Sim'
                        : 'Simulate Route'}
                    </span>
                  </Button>
                </div>

                {gpsMode === 'simulate' ? (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span className="text-emerald-600 dark:text-emerald-400">
                        Simulating live movement...
                      </span>
                      <span className="tabular-nums font-mono">{simProgressPct}%</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-muted)]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all duration-300"
                        style={{ width: `${simProgressPct}%` }}
                      />
                    </div>
                  </div>
                ) : null}

                {telemetry ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 px-3 py-2 text-[11px]">
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Gauge className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                      {Math.round(telemetry.speedKmh)} km/h · {Math.round(telemetry.heading)}°
                    </span>
                    <span className="font-mono text-[var(--text-muted)]">
                      {telemetry.lat.toFixed(4)}, {telemetry.lng.toFixed(4)} ({telemetry.via.toUpperCase()})
                    </span>
                  </div>
                ) : null}

                <LeafletMap
                  center={[
                    telemetry?.lat ??
                      primaryDelivery?.pickup.location.coordinates[1] ??
                      profile.currentLocation.coordinates[1],
                    telemetry?.lng ??
                      primaryDelivery?.pickup.location.coordinates[0] ??
                      profile.currentLocation.coordinates[0],
                  ]}
                  zoom={13}
                  markers={simMarkers}
                  polylines={simPolylines}
                  className="h-[220px]"
                  ariaLabel="Driver live GPS route preview map"
                />
              </CardContent>
            </Card>
          ) : null}

          {!profile.isVerified ? (
            <Alert variant="warning">
              <div className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Your driver profile is awaiting manager verification. You can go{' '}
                  <strong>Available</strong> once verified.
                </span>
              </div>
            </Alert>
          ) : null}

          {updateError ? (
            <Alert variant="danger">{normalizeApiError(updateError).message}</Alert>
          ) : null}

          {/* Big Touch Controls */}
          <Card>
            <CardHeader>
              <CardTitle as="h2">Switch Duty Status</CardTitle>
              <CardDescription>
                One-tap shift controls optimized for mobile screens.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {STATUS_OPTIONS.map((opt) => {
                const isSelected = profile.availabilityStatus === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={
                      isUpdating ||
                      (opt.value === 'AVAILABLE' && !profile.isVerified)
                    }
                    onClick={() => void handleSetStatus(opt.value)}
                    className={cn(
                      'flex min-h-16 w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-50',
                      isSelected
                        ? opt.value === 'AVAILABLE'
                          ? 'border-emerald-500 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
                          : opt.value === 'ON_BREAK'
                            ? 'border-amber-500 bg-amber-500/12 text-amber-800 dark:text-amber-200'
                            : 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]'
                    )}
                  >
                    <span className="flex items-center gap-3.5">
                      <span
                        className={cn(
                          'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                          isSelected
                            ? 'bg-white/80 text-slate-900 dark:bg-slate-900/60 dark:text-white'
                            : 'bg-[var(--bg-muted)] text-[var(--text-secondary)]'
                        )}
                      >
                        {opt.value === 'AVAILABLE' ? (
                          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                        ) : opt.value === 'ON_BREAK' ? (
                          <Clock className="h-5 w-5" aria-hidden="true" />
                        ) : (
                          <Power className="h-5 w-5" aria-hidden="true" />
                        )}
                      </span>
                      <span>
                        <span className="block text-sm font-bold">{opt.label}</span>
                        <span className="block text-xs opacity-80">{opt.description}</span>
                      </span>
                    </span>
                    {isSelected ? (
                      <Badge
                        variant={
                          opt.value === 'AVAILABLE'
                            ? 'success'
                            : opt.value === 'ON_BREAK'
                              ? 'warning'
                              : 'info'
                        }
                      >
                        Current
                      </Badge>
                    ) : null}
                  </button>
                );
              })}
            </CardContent>
          </Card>

          {/* 2x2 Fleet Profile Bento */}
          <div className="grid grid-cols-2 gap-3">
            <Card className="p-4">
              <MapPin className="mb-2 h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
              <p className="text-[11px] font-medium text-[var(--text-muted)]">Hub</p>
              <p className="mt-0.5 truncate text-sm font-bold">
                {profile.hubName ?? profile.hubId}
              </p>
            </Card>
            <Card className="p-4">
              <Bike className="mb-2 h-4 w-4 text-[var(--accent-secondary)]" aria-hidden="true" />
              <p className="text-[11px] font-medium text-[var(--text-muted)]">Vehicle</p>
              <p className="mt-0.5 truncate font-mono text-sm font-bold">
                {profile.vehiclePlate ?? 'Unassigned'}
              </p>
            </Card>
            <Card className="p-4">
              <Package className="mb-2 h-4 w-4 text-amber-500" aria-hidden="true" />
              <p className="text-[11px] font-medium text-[var(--text-muted)]">Capacity</p>
              <p className="mt-0.5 tabular-nums text-sm font-bold">
                {profile.maxConcurrentDeliveries} orders max
              </p>
            </Card>
            <Card className="p-4">
              <Award className="mb-2 h-4 w-4 text-rose-500" aria-hidden="true" />
              <p className="text-[11px] font-medium text-[var(--text-muted)]">Verification</p>
              <p className="mt-0.5 text-sm font-bold">
                {profile.isVerified ? 'Verified' : 'Pending'}
              </p>
            </Card>
          </div>

          {/* Recent Offer Activity */}
          {recentAssignments.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle as="h2">Recent Assignments</CardTitle>
                <CardDescription>Your latest offer responses and timers.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {recentAssignments.slice(0, 5).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono font-semibold">
                        Order {item.deliveryId.slice(-6)}
                      </p>
                      <p className="truncate text-[10px] text-[var(--text-muted)]">
                        {item.assignedBy} · Attempt #{item.attemptNumber}
                      </p>
                    </div>
                    <Badge
                      variant={
                        item.status === 'ACCEPTED'
                          ? 'success'
                          : item.status === 'OFFERED'
                            ? 'info'
                            : item.status === 'EXPIRED'
                              ? 'warning'
                              : 'danger'
                      }
                    >
                      {item.status}
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          {/* Reject Offer Reason Dialog */}
          <Dialog
            open={Boolean(rejectTargetId)}
            onClose={() => {
              setRejectTargetId(null);
              setRejectionReason('');
            }}
            title="Reject Dispatch Offer"
            description="Provide a brief reason so dispatch can cascade this order to the next nearest eligible rider."
            footer={
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setRejectTargetId(null);
                    setRejectionReason('');
                  }}
                >
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  disabled={rejectionReason.trim().length < 3}
                  isLoading={isRejecting}
                  onClick={() => void handleConfirmReject()}
                >
                  Confirm Reject
                </Button>
              </>
            }
          >
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {[
                  'Too far from pickup',
                  'Vehicle issue',
                  'Ending shift soon',
                  'Heavy traffic delay',
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRejectionReason(preset)}
                    className="cursor-pointer rounded-full border border-[var(--border-subtle)] bg-[var(--bg-muted)] px-2.5 py-1 text-[11px] font-medium hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                maxLength={300}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="Enter reason (minimum 3 characters)..."
                aria-label="Rejection reason"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/20"
              />
              {rejectError ? (
                <Alert variant="danger">
                  {normalizeApiError(rejectError).message}
                </Alert>
              ) : null}
            </div>
          </Dialog>

          {/* Proof of Delivery Completion Sheet (OTP + Photo + Signature + COD) */}
          <PodCompletionSheet
            delivery={podTarget}
            currentCoords={
              telemetry
                ? [telemetry.lng, telemetry.lat]
                : profile.currentLocation.coordinates
            }
            onClose={() => setPodTarget(null)}
          />

          {/* Structured Failed Delivery Dialog */}
          <Dialog
            open={Boolean(failTarget)}
            onClose={() => {
              setFailTarget(null);
              setFailureNotes('');
            }}
            title="Report Delivery Issue"
            description="Select a mandatory failure reason code so dispatch can coordinate re-attempt or return."
            footer={
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setFailTarget(null);
                    setFailureNotes('');
                  }}
                >
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  isLoading={isFailing}
                  onClick={() => void handleConfirmFail()}
                >
                  Mark Delivery Failed
                </Button>
              </>
            }
          >
            <div className="space-y-3">
              {failError ? (
                <Alert variant="danger">
                  {normalizeApiError(failError).message}
                </Alert>
              ) : null}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {Object.values(FAILURE_REASON_CODES).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setFailureReason(code)}
                    className={cn(
                      'cursor-pointer rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-all',
                      failureReason === code
                        ? 'border-rose-500 bg-rose-500/12 text-rose-700 dark:text-rose-200'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                    )}
                  >
                    {code.replace(/_/g, ' ')}
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                maxLength={500}
                value={failureNotes}
                onChange={(e) => setFailureNotes(e.target.value)}
                placeholder="Additional notes (optional, min 3 chars if entered)..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/20"
              />
            </div>
          </Dialog>
        </>
      ) : null}
    </div>
  );
}
