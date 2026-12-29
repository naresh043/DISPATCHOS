import {
  PERMISSIONS,
  hasPermissionInList,
  type DeliveryAssignmentDto,
  type DriverDto,
  type DriverLiveLocationDto,
} from '@dispatchos/shared';
import {
  AlertTriangle,
  ArrowRight,
  Bike,
  Clock,
  Layers,
  MapPin,
  Package,
  PackagePlus,
  Radar,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  UserCheck,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Alert } from '@/shared/components/feedback/Alert';
import { EmptyState } from '@/shared/components/feedback/EmptyState';
import { Skeleton } from '@/shared/components/feedback/Skeleton';
import {
  LeafletMap,
  type MapMarkerItem,
  type MapPolygonItem,
  type MapPolylineItem,
} from '@/shared/components/maps/LeafletMap';
import { Badge } from '@/shared/components/ui/Badge';
import { Button, buttonVariants } from '@/shared/components/ui/Button';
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
import {
  useAutoAssignMutation,
  useGetDispatchCandidatesQuery,
  useGetDispatchQueueQuery,
  useManualAssignMutation,
  type QueuedDeliveryItemDto,
} from '@/shared/api/dispatchApi';
import { useGetHubsQuery, useGetZonesQuery } from '@/shared/api/fleetApi';
import { useSocket } from '@/shared/hooks/useSocket';
import { cn } from '@/shared/utils/cn';

const OFFER_TTL_MS = 45_000;
const ZONE_COLORS = ['#4f46e5', '#059669', '#0284c7', '#d97706', '#7c3aed'];

type MobilePane = 'queue' | 'map' | 'drivers';
type PriorityFilter = 'ALL' | 'EXPRESS' | 'STANDARD';
type DriverListTab = 'ranked' | 'fleet';

function formatCountdown(expiresAtIso: string, nowMs: number): {
  secondsLeft: number;
  label: string;
  pct: number;
} {
  const remainingMs = Math.max(0, new Date(expiresAtIso).getTime() - nowMs);
  const secondsLeft = Math.ceil(remainingMs / 1000);
  const label = `00:${String(secondsLeft).padStart(2, '0')}`;
  const pct = Math.max(0, Math.min(100, (remainingMs / OFFER_TTL_MS) * 100));
  return { secondsLeft, label, pct };
}

function getDriverStatusColor(status: DriverDto['availabilityStatus']): string {
  if (status === 'AVAILABLE') return '#10b981';
  if (status === 'ON_BREAK') return '#f59e0b';
  return '#64748b';
}

function ScoreMetricChip({
  code,
  label,
  weight,
  value,
}: {
  code: string;
  label: string;
  weight: string;
  value: number;
}) {
  const pct = Math.round(value * 100);
  return (
    <div
      title={`${label} (${weight}): ${pct}%`}
      className="flex flex-col items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 px-1.5 py-1 text-center"
    >
      <span className="text-[9px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
        {code}
      </span>
      <span className="tabular-nums font-mono text-[11px] font-bold text-[var(--text-primary)]">
        {pct}
      </span>
    </div>
  );
}

export function DispatchConsolePage() {
  const dispatch = useAppDispatch();
  const session = useAppSelector((state) => state.auth.session);
  const accessToken = useAppSelector((state) => state.auth.accessToken);
  const canAssign = session
    ? hasPermissionInList(session.permissions, PERMISSIONS.DISPATCH_ASSIGN)
    : false;
  const canReadHubs = session
    ? hasPermissionInList(session.permissions, PERMISSIONS.HUBS_READ)
    : false;
  const canReadZones = session
    ? hasPermissionInList(session.permissions, PERMISSIONS.ZONES_READ)
    : false;

  const [mobilePane, setMobilePane] = useState<MobilePane>('queue');
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDeliveryId, setSelectedDeliveryId] = useState<string | null>(
    null
  );
  const [driverTab, setDriverTab] = useState<DriverListTab>('ranked');
  const [autoPoll, setAutoPoll] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [liveDriverLocs, setLiveDriverLocs] = useState<
    Record<string, DriverLiveLocationDto>
  >({});

  const { socket, status: socketStatus } = useSocket({
    token: accessToken,
    organizationId: session?.activeOrganizationId,
    enabled: Boolean(accessToken),
  });

  const [overrideTarget, setOverrideTarget] = useState<{
    delivery: QueuedDeliveryItemDto;
    driver: DriverDto;
    scoreTotal?: number;
  } | null>(null);
  const [overrideReason, setOverrideReason] = useState('');

  const {
    data: queue,
    isLoading,
    isFetching,
    error: queueError,
    refetch: refetchQueue,
  } = useGetDispatchQueueQuery(undefined, {
    pollingInterval: autoPoll ? 5_000 : 0,
  });

  const { data: hubsData } = useGetHubsQuery(
    { page: 1, limit: 100 },
    { skip: !canReadHubs }
  );
  const { data: zonesData } = useGetZonesQuery(
    { page: 1, limit: 100 },
    { skip: !canReadZones }
  );

  // Filter queued deliveries
  const filteredDeliveries = useMemo(() => {
    const items = queue?.deliveries ?? [];
    const needle = searchQuery.trim().toLowerCase();
    return items.filter((d) => {
      if (priorityFilter !== 'ALL' && d.package.priority !== priorityFilter) {
        return false;
      }
      if (!needle) return true;
      return (
        d.trackingToken.toLowerCase().includes(needle) ||
        (d.externalReferenceId ?? '').toLowerCase().includes(needle) ||
        d.pickup.address.toLowerCase().includes(needle) ||
        d.dropoff.address.toLowerCase().includes(needle) ||
        d.package.description.toLowerCase().includes(needle)
      );
    });
  }, [queue, priorityFilter, searchQuery]);

  // Keep a valid delivery selected whenever queue changes
  useEffect(() => {
    if (filteredDeliveries.length === 0) {
      if (selectedDeliveryId !== null) setSelectedDeliveryId(null);
      return;
    }
    const stillPresent = filteredDeliveries.some(
      (d) => d.id === selectedDeliveryId
    );
    if (!stillPresent) {
      setSelectedDeliveryId(filteredDeliveries[0]!.id);
    }
  }, [filteredDeliveries, selectedDeliveryId]);

  const selectedDelivery = useMemo(
    () =>
      filteredDeliveries.find((d) => d.id === selectedDeliveryId) ??
      filteredDeliveries[0] ??
      null,
    [filteredDeliveries, selectedDeliveryId]
  );

  const hasActiveOffers = (queue?.pendingOffers.length ?? 0) > 0;
  useEffect(() => {
    if (!hasActiveOffers) return undefined;
    const id = window.setInterval(() => setNowMs(Date.now()), 1_000);
    return () => window.clearInterval(id);
  }, [hasActiveOffers]);

  const {
    data: candidates,
    isLoading: candidatesLoading,
    isFetching: candidatesFetching,
    error: candidatesError,
    refetch: refetchCandidates,
  } = useGetDispatchCandidatesQuery(selectedDelivery?.id ?? '', {
    skip: !selectedDelivery,
    pollingInterval: autoPoll && selectedDelivery ? 5_000 : 0,
  });

  const [autoAssign, { isLoading: isAutoAssigning }] = useAutoAssignMutation();
  const [manualAssign, { isLoading: isManualAssigning, error: manualError }] =
    useManualAssignMutation();

  // Real-time Socket.IO fleet location updates + instant queue refreshes
  useEffect(() => {
    if (!socket) return undefined;

    const onLocationUpdated = (loc: DriverLiveLocationDto) => {
      if (!loc?.driverId || typeof loc.lat !== 'number' || typeof loc.lng !== 'number') {
        return;
      }
      setLiveDriverLocs((prev) => ({ ...prev, [loc.driverId]: loc }));
    };

    const onQueueEvent = () => {
      void refetchQueue();
      if (selectedDelivery?.id) void refetchCandidates();
    };

    socket.on('driver:location-updated', onLocationUpdated);
    socket.on('delivery:created', onQueueEvent);
    socket.on('delivery:status-updated', onQueueEvent);
    socket.on('dispatch:offer', onQueueEvent);
    socket.on('dispatch:accepted', onQueueEvent);
    socket.on('dispatch:rejected', onQueueEvent);
    socket.on('dispatch:offer-expired', onQueueEvent);
    socket.on('dispatch:escalation', onQueueEvent);

    return () => {
      socket.off('driver:location-updated', onLocationUpdated);
      socket.off('delivery:created', onQueueEvent);
      socket.off('delivery:status-updated', onQueueEvent);
      socket.off('dispatch:offer', onQueueEvent);
      socket.off('dispatch:accepted', onQueueEvent);
      socket.off('dispatch:rejected', onQueueEvent);
      socket.off('dispatch:offer-expired', onQueueEvent);
      socket.off('dispatch:escalation', onQueueEvent);
    };
  }, [socket, refetchQueue, refetchCandidates, selectedDelivery?.id]);

  const driverNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of queue?.drivers ?? []) {
      map.set(d.id, d.user?.name ?? `Driver ${d.id.slice(-4)}`);
    }
    return map;
  }, [queue]);

  const readyDriverCount = useMemo(
    () =>
      (queue?.drivers ?? []).filter(
        (d) =>
          d.isVerified &&
          d.availabilityStatus === 'AVAILABLE' &&
          d.activeDeliveryCount + d.pendingOfferCount <
            d.maxConcurrentDeliveries
      ).length,
    [queue]
  );

  const mapCenter: [number, number] = useMemo(() => {
    if (selectedDelivery) {
      return [
        selectedDelivery.pickup.location.coordinates[1],
        selectedDelivery.pickup.location.coordinates[0],
      ];
    }
    const firstQueued = queue?.deliveries[0];
    if (firstQueued) {
      return [
        firstQueued.pickup.location.coordinates[1],
        firstQueued.pickup.location.coordinates[0],
      ];
    }
    const firstHub = hubsData?.items[0];
    if (firstHub) {
      return [firstHub.location.coordinates[1], firstHub.location.coordinates[0]];
    }
    return [12.9716, 77.5946];
  }, [selectedDelivery, queue, hubsData]);

  const mapMarkers: MapMarkerItem[] = useMemo(() => {
    const markers: MapMarkerItem[] = [];

    for (const hub of hubsData?.items ?? []) {
      markers.push({
        id: `hub-${hub.id}`,
        lat: hub.location.coordinates[1],
        lng: hub.location.coordinates[0],
        label: `Hub: ${hub.name} (${hub.code})`,
        color: '#4f46e5',
        kind: 'hub',
        radiusMeters: hub.serviceRadiusKm * 1000,
      });
    }

    for (const del of queue?.deliveries ?? []) {
      const isSelected = del.id === selectedDelivery?.id;
      markers.push({
        id: `pickup-${del.id}`,
        lat: del.pickup.location.coordinates[1],
        lng: del.pickup.location.coordinates[0],
        label: `${isSelected ? '★ ' : ''}${del.package.priority} Pickup · ${del.externalReferenceId ?? del.trackingToken.slice(0, 8)}`,
        color: isSelected
          ? '#4f46e5'
          : del.package.priority === 'EXPRESS'
            ? '#f59e0b'
            : '#0284c7',
        kind: isSelected ? 'pickup' : 'dot',
      });
    }

    if (selectedDelivery) {
      markers.push({
        id: `dropoff-${selectedDelivery.id}`,
        lat: selectedDelivery.dropoff.location.coordinates[1],
        lng: selectedDelivery.dropoff.location.coordinates[0],
        label: `Drop-off · ${selectedDelivery.dropoff.address}`,
        color: '#059669',
        kind: 'dropoff',
      });
    }

    for (const drv of queue?.drivers ?? []) {
      const live = liveDriverLocs[drv.id];
      const lat = live?.lat ?? drv.currentLocation.coordinates[1];
      const lng = live?.lng ?? drv.currentLocation.coordinates[0];
      const heading = live?.heading ?? 0;
      const speedSuffix =
        live && live.speedKmh > 0 ? ` · ${Math.round(live.speedKmh)} km/h` : '';
      const labelName = drv.user?.name ?? `Driver ${drv.id.slice(-4)}`;
      markers.push({
        id: `driver-${drv.id}`,
        lat,
        lng,
        heading,
        live: Boolean(live) || drv.availabilityStatus === 'AVAILABLE',
        kind: 'driver',
        label: `${labelName} · ${drv.availabilityStatus}${speedSuffix} (${drv.activeDeliveryCount}/${drv.maxConcurrentDeliveries})`,
        color: getDriverStatusColor(drv.availabilityStatus),
      });
    }

    return markers;
  }, [hubsData, queue, selectedDelivery, liveDriverLocs]);

  const mapPolylines: MapPolylineItem[] = useMemo(() => {
    if (!selectedDelivery) return [];
    return [
      {
        id: `selected-route-${selectedDelivery.id}`,
        points: [
          [
            selectedDelivery.pickup.location.coordinates[1],
            selectedDelivery.pickup.location.coordinates[0],
          ],
          [
            selectedDelivery.dropoff.location.coordinates[1],
            selectedDelivery.dropoff.location.coordinates[0],
          ],
        ],
        color: '#6366f1',
        weight: 3,
        opacity: 0.65,
        dashArray: '6 7',
        label: 'Selected delivery path',
      },
    ];
  }, [selectedDelivery]);

  const mapPolygons: MapPolygonItem[] = useMemo(
    () =>
      (zonesData?.items ?? []).map((zone, idx) => ({
        id: zone.id,
        label: `${zone.name} · ${zone.slaMinutes}m SLA`,
        geometry: zone.geometry,
        color: ZONE_COLORS[idx % ZONE_COLORS.length],
        active: zone.isActive,
        selected: selectedDelivery?.zoneId === zone.id,
      })),
    [zonesData, selectedDelivery]
  );

  const handleAutoAssign = async (delivery: QueuedDeliveryItemDto) => {
    try {
      const offer: DeliveryAssignmentDto = await autoAssign({
        deliveryId: delivery.id,
      }).unwrap();
      const targetName = driverNameById.get(offer.driverId) ?? 'top driver';
      dispatch(
        pushToast({
          title: `Offer sent to ${targetName}`,
          description: `45-second acceptance window started (Attempt #${offer.attemptNumber}).`,
          variant: 'success',
        })
      );
      setSelectedDeliveryId(delivery.id);
    } catch (err) {
      dispatch(
        pushToast({
          title: 'Auto-dispatch could not send offer',
          description: normalizeApiError(err).message,
          variant: 'danger',
        })
      );
    }
  };

  const handleConfirmManualAssign = async () => {
    if (!overrideTarget) return;
    try {
      const res = await manualAssign({
        deliveryId: overrideTarget.delivery.id,
        driverId: overrideTarget.driver.id,
        reason: overrideReason.trim().length >= 3 ? overrideReason.trim() : undefined,
      }).unwrap();
      const name =
        overrideTarget.driver.user?.name ?? `Driver ${res.assignment.driverId.slice(-4)}`;
      dispatch(
        pushToast({
          title: `Assigned to ${name}`,
          description: 'Delivery moved to ASSIGNED and driver workload updated.',
          variant: 'success',
        })
      );
      setOverrideTarget(null);
      setOverrideReason('');
    } catch {
      // Displayed inside modal
    }
  };

  const handleManualRefresh = () => {
    void refetchQueue();
    if (selectedDelivery) void refetchCandidates();
  };

  const fleetDriversSorted = useMemo(() => {
    const list = [...(queue?.drivers ?? [])];
    list.sort((a, b) => {
      const rank = (d: DriverDto) =>
        d.isVerified && d.availabilityStatus === 'AVAILABLE'
          ? 0
          : d.isVerified
            ? 1
            : 2;
      const diff = rank(a) - rank(b);
      return diff !== 0 ? diff : b.reliabilityScore - a.reliabilityScore;
    });
    return list;
  }, [queue]);

  return (
    <div className="space-y-5">
      {/* Executive Command Header */}
      <section className="relative overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-sm)] sm:p-6">
        <div
          className="pointer-events-none absolute -top-24 -right-16 h-56 w-56 rounded-full bg-indigo-500/12 blur-3xl dark:bg-indigo-500/20"
          aria-hidden="true"
        />
        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="info" className="gap-1.5">
                <Radar className="h-3 w-3" aria-hidden="true" />
                Live Dispatch Engine
              </Badge>
              <Badge
                variant={socketStatus === 'connected' ? 'success' : 'neutral'}
                className="gap-1.5 font-mono"
              >
                <Radio
                  className={cn(
                    'h-3 w-3',
                    socketStatus === 'connected' && 'animate-pulse'
                  )}
                  aria-hidden="true"
                />
                {socketStatus === 'connected'
                  ? 'Live WS'
                  : '₹0 Polling · 45s TTL'}
              </Badge>
            </div>
            <h1 className="font-[family-name:var(--font-display)] text-[clamp(1.35rem,1.1rem+1vw,1.9rem)] font-extrabold tracking-tight">
              Intelligent Dispatch Console
            </h1>
            <p className="max-w-2xl text-xs text-[var(--text-secondary)] sm:text-sm">
              Rank eligible riders deterministically (0.40D + 0.25W + 0.15C + 0.10Z + 0.10R), trigger auto-dispatch with atomic locking, or manually override.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 px-3 py-1.5 text-xs">
              <span className="font-medium text-[var(--text-muted)]">Queue</span>
              <span className="tabular-nums font-bold text-[var(--text-primary)]">
                {queue?.deliveries.length ?? 0}
              </span>
              <span className="text-[var(--border-strong)]">·</span>
              <span className="font-medium text-[var(--text-muted)]">Offers</span>
              <span className="tabular-nums font-bold text-amber-600 dark:text-amber-400">
                {queue?.pendingOffers.length ?? 0}
              </span>
              <span className="text-[var(--border-strong)]">·</span>
              <span className="font-medium text-[var(--text-muted)]">Ready</span>
              <span className="tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                {readyDriverCount}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setAutoPoll((v) => !v)}
              className={cn(
                'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors',
                autoPoll
                  ? 'border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              )}
            >
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  autoPoll ? 'status-pulse-dot bg-emerald-500' : 'bg-slate-400'
                )}
                aria-hidden="true"
              />
              {autoPoll ? 'Live 5s' : 'Paused'}
            </button>

            <Button
              variant="outline"
              size="sm"
              onClick={handleManualRefresh}
              isLoading={isFetching && !isLoading}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Refresh</span>
            </Button>
          </div>
        </div>
      </section>

      {queueError ? (
        <Alert variant="danger">{normalizeApiError(queueError).message}</Alert>
      ) : null}

      {/* Mobile / Tablet Pane Switcher (< xl) */}
      <div
        role="tablist"
        aria-label="Dispatch workspace view"
        className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 xl:hidden"
      >
        {(
          [
            { id: 'queue', label: 'Queue', count: filteredDeliveries.length, Icon: Package },
            { id: 'map', label: 'Map', count: mapMarkers.length, Icon: MapPin },
            { id: 'drivers', label: 'Drivers', count: candidates?.length ?? 0, Icon: Bike },
          ] as const
        ).map(({ id, label, count, Icon }) => {
          const active = mobilePane === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setMobilePane(id)}
              className={cn(
                'flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold transition-all',
                active
                  ? 'bg-[var(--accent-primary)] text-white shadow-[var(--shadow-sm)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]'
              )}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{label}</span>
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.5 tabular-nums text-[10px]',
                  active ? 'bg-white/20 text-white' : 'bg-[var(--bg-muted)] text-[var(--text-muted)]'
                )}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* 3-Pane Split-Screen Desktop Console */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12 xl:items-start">
        {/* LEFT PANE: Queued Deliveries */}
        <Card
          className={cn(
            'flex flex-col overflow-hidden xl:col-span-4',
            mobilePane !== 'queue' && 'hidden xl:flex'
          )}
        >
          <CardHeader className="space-y-3 border-b border-[var(--border-subtle)] pb-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle as="h2">Queued Deliveries</CardTitle>
                <CardDescription>
                  Select an order to score candidates &amp; dispatch.
                </CardDescription>
              </div>
              <Badge variant="info">{filteredDeliveries.length}</Badge>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search token, ref, address..."
                  aria-label="Search queued deliveries"
                  className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 pr-3 pl-8 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/20"
                />
              </div>
              <div className="flex shrink-0 gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 p-1">
                {(['ALL', 'EXPRESS', 'STANDARD'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPriorityFilter(p)}
                    className={cn(
                      'cursor-pointer rounded-lg px-2 py-1 text-[10px] font-bold uppercase tracking-wide transition-colors',
                      priorityFilter === p
                        ? 'bg-[var(--bg-surface)] text-[var(--accent-primary)] shadow-[var(--shadow-sm)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    )}
                  >
                    {p === 'ALL' ? 'All' : p === 'EXPRESS' ? 'Exp' : 'Std'}
                  </button>
                ))}
              </div>
            </div>
          </CardHeader>

          <CardContent className="max-h-[600px] space-y-3 overflow-y-auto p-3 sm:p-4">
            {isLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-32 w-full rounded-2xl" />
                <Skeleton className="h-32 w-full rounded-2xl" />
              </div>
            ) : filteredDeliveries.length === 0 ? (
              <EmptyState
                icon={<Package className="h-6 w-6" />}
                title="Dispatch queue is clear"
                description="Create a manual delivery, upload a CSV batch, or ingest orders via API to start dispatching."
                action={
                  <Link
                    to="/app/deliveries"
                    className={buttonVariants({ variant: 'primary', size: 'sm' })}
                  >
                    <PackagePlus className="h-4 w-4" aria-hidden="true" />
                    <span>Go to Deliveries</span>
                  </Link>
                }
              />
            ) : (
              filteredDeliveries.map((del) => {
                const isSelected = del.id === selectedDelivery?.id;
                const offer = del.activeOffer;
                const countdown = offer
                  ? formatCountdown(offer.expiresAt, nowMs)
                  : null;
                const offerDriverName = offer
                  ? driverNameById.get(offer.driverId) ?? 'Driver'
                  : null;

                return (
                  <article
                    key={del.id}
                    className={cn(
                      'rounded-2xl border p-3.5 transition-all duration-150',
                      isSelected
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]/50 shadow-[var(--shadow-sm)] ring-1 ring-[var(--accent-primary)]/20'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDeliveryId(del.id);
                        if (window.innerWidth < 1280) setMobilePane('drivers');
                      }}
                      className="w-full cursor-pointer text-left"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs font-bold text-[var(--text-primary)]">
                            {del.externalReferenceId ?? del.trackingToken.slice(0, 10)}
                          </span>
                          <Badge
                            variant={
                              del.package.priority === 'EXPRESS' ? 'warning' : 'neutral'
                            }
                          >
                            {del.package.priority === 'EXPRESS' ? (
                              <Zap className="h-3 w-3" aria-hidden="true" />
                            ) : null}
                            {del.package.priority}
                          </Badge>
                        </div>
                        <span className="tabular-nums text-[11px] font-semibold text-[var(--text-muted)]">
                          {del.package.weightKg} kg · {del.pricing.distanceKm} km
                        </span>
                      </div>

                      <p className="mt-2 truncate text-xs font-semibold text-[var(--text-primary)]">
                        {del.package.description}
                      </p>

                      <div className="mt-2 space-y-1 text-[11px] text-[var(--text-secondary)]">
                        <p className="flex items-center gap-1.5 truncate">
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                          <span className="truncate">{del.pickup.address}</span>
                        </p>
                        <p className="flex items-center gap-1.5 truncate">
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                          <span className="truncate">{del.dropoff.address}</span>
                        </p>
                      </div>
                    </button>

                    {/* Active 45s Offer Timer Banner */}
                    {offer && countdown ? (
                      <div className="mt-3 space-y-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-2.5">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            Offered to {offerDriverName}
                          </span>
                          <span className="tabular-nums font-mono font-bold text-amber-700 dark:text-amber-200">
                            {countdown.label}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-amber-500/20">
                          <div
                            className="h-full rounded-full bg-amber-500 transition-all duration-500"
                            style={{ width: `${countdown.pct}%` }}
                          />
                        </div>
                      </div>
                    ) : null}

                    {/* Action Footer */}
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)]/70 pt-2.5">
                      <span className="text-[10px] font-medium text-[var(--text-muted)]">
                        {del.attemptsCount > 0
                          ? `${del.attemptsCount} attempt${del.attemptsCount === 1 ? '' : 's'}`
                          : 'Awaiting dispatch'}
                        {' · '}
                        {del.paymentMethod}
                      </span>

                      {canAssign ? (
                        <Button
                          size="sm"
                          variant={offer ? 'secondary' : 'primary'}
                          disabled={Boolean(offer) || isAutoAssigning}
                          isLoading={isAutoAssigning && selectedDeliveryId === del.id}
                          onClick={() => void handleAutoAssign(del)}
                        >
                          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{offer ? 'Pending...' : 'Auto-Dispatch'}</span>
                        </Button>
                      ) : null}
                    </div>
                  </article>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* CENTER PANE: Live Coverage Map */}
        <Card
          className={cn(
            'overflow-hidden xl:col-span-4',
            mobilePane !== 'map' && 'hidden xl:block'
          )}
        >
          <CardHeader className="border-b border-[var(--border-subtle)] pb-3.5">
            <CardTitle as="h2">Live Fleet Map</CardTitle>
            <CardDescription>
              Hubs, geofences, queued pickups &amp; real-time rider positions.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 p-3 sm:p-4">
            <LeafletMap
              center={mapCenter}
              zoom={12}
              markers={mapMarkers}
              polylines={mapPolylines}
              polygons={mapPolygons}
              className="h-[420px] xl:h-[500px]"
              ariaLabel="Dispatch Console live hub, zone, pickup, and driver coverage map"
            />
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-indigo-600" />
                Hub
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-600" />
                Selected Pickup
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                Available Rider
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                On Break / Express
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-slate-500" />
                Offline
              </span>
            </div>
          </CardContent>
        </Card>

        {/* RIGHT PANE: Ranked Candidates & Manual Override */}
        <Card
          className={cn(
            'flex flex-col overflow-hidden xl:col-span-4',
            mobilePane !== 'drivers' && 'hidden xl:flex'
          )}
        >
          <CardHeader className="space-y-3 border-b border-[var(--border-subtle)] pb-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <CardTitle as="h2">
                  {driverTab === 'ranked' ? 'Scored Candidates' : 'All Fleet Drivers'}
                </CardTitle>
                <CardDescription className="truncate">
                  {selectedDelivery
                    ? `For ${selectedDelivery.externalReferenceId ?? selectedDelivery.trackingToken.slice(0, 10)}`
                    : 'Pick a queued delivery to rank riders.'}
                </CardDescription>
              </div>
              {candidatesFetching ? (
                <Badge variant="neutral">Syncing</Badge>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 p-1">
              <button
                type="button"
                onClick={() => setDriverTab('ranked')}
                className={cn(
                  'cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors',
                  driverTab === 'ranked'
                    ? 'bg-[var(--bg-surface)] text-[var(--accent-primary)] shadow-[var(--shadow-sm)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                )}
              >
                Ranked ({candidates?.length ?? 0})
              </button>
              <button
                type="button"
                onClick={() => setDriverTab('fleet')}
                className={cn(
                  'cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors',
                  driverTab === 'fleet'
                    ? 'bg-[var(--bg-surface)] text-[var(--accent-primary)] shadow-[var(--shadow-sm)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                )}
              >
                All Fleet ({queue?.drivers.length ?? 0})
              </button>
            </div>

            {driverTab === 'ranked' ? (
              <p className="flex flex-wrap items-center gap-1.5 text-[10px] font-medium text-[var(--text-muted)]">
                <Layers className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>D:40% · W:25% · C:15% · Z:10% · R:10%</span>
              </p>
            ) : null}
          </CardHeader>

          <CardContent className="max-h-[600px] space-y-3 overflow-y-auto p-3 sm:p-4">
            {!selectedDelivery ? (
              <EmptyState
                icon={<Radar className="h-6 w-6" />}
                title="No delivery selected"
                description="Choose an order from the Dispatch Queue to inspect deterministic candidate scores."
              />
            ) : driverTab === 'ranked' ? (
              candidatesLoading ? (
                <div className="space-y-3">
                  <Skeleton className="h-32 w-full rounded-2xl" />
                  <Skeleton className="h-32 w-full rounded-2xl" />
                </div>
              ) : candidatesError ? (
                <Alert variant="danger">
                  {normalizeApiError(candidatesError).message}
                </Alert>
              ) : (candidates?.length ?? 0) === 0 ? (
                <EmptyState
                  icon={<AlertTriangle className="h-6 w-6" />}
                  title="No auto-eligible drivers"
                  description="All verified available riders may be offline, at capacity, overweight for their vehicle, or already rejected this order."
                  action={
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setDriverTab('fleet')}
                    >
                      <span>View All Fleet</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  }
                />
              ) : (
                candidates!.map((cand, idx) => {
                  const scorePct = Math.round(cand.scoreBreakdown.total * 100);
                  const name =
                    cand.driver.user?.name ?? `Driver ${cand.driver.id.slice(-4)}`;
                  return (
                    <article
                      key={cand.driver.id}
                      className={cn(
                        'rounded-2xl border p-3.5 transition-all',
                        idx === 0
                          ? 'border-emerald-500/45 bg-emerald-500/5'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={cn(
                                'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-extrabold',
                                idx === 0
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-[var(--bg-muted)] text-[var(--text-secondary)]'
                              )}
                            >
                              #{idx + 1}
                            </span>
                            <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                              {name}
                            </p>
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">
                            {cand.driver.hubName ?? 'Hub'} ·{' '}
                            <span className="font-mono">
                              {cand.driver.vehiclePlate ?? 'No vehicle'}
                            </span>
                          </p>
                        </div>

                        <div className="shrink-0 text-right">
                          <p className="tabular-nums font-[family-name:var(--font-display)] text-lg font-extrabold leading-none text-[var(--accent-secondary)]">
                            {scorePct}
                          </p>
                          <p className="text-[9px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                            Score
                          </p>
                        </div>
                      </div>

                      {/* Score Progress Bar */}
                      <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-muted)]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all duration-300"
                          style={{ width: `${scorePct}%` }}
                        />
                      </div>

                      {/* D/W/C/Z/R Breakdown */}
                      <div className="mt-2.5 grid grid-cols-5 gap-1.5">
                        <ScoreMetricChip
                          code="D"
                          label="Proximity"
                          weight="40%"
                          value={cand.scoreBreakdown.proximity}
                        />
                        <ScoreMetricChip
                          code="W"
                          label="Workload"
                          weight="25%"
                          value={cand.scoreBreakdown.workload}
                        />
                        <ScoreMetricChip
                          code="C"
                          label="Capacity"
                          weight="15%"
                          value={cand.scoreBreakdown.capacity}
                        />
                        <ScoreMetricChip
                          code="Z"
                          label="Zone/Hub"
                          weight="10%"
                          value={cand.scoreBreakdown.zone}
                        />
                        <ScoreMetricChip
                          code="R"
                          label="Reliability"
                          weight="10%"
                          value={cand.scoreBreakdown.reliability}
                        />
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)]/70 pt-2.5">
                        <span className="tabular-nums text-[11px] text-[var(--text-secondary)]">
                          <strong>{cand.distanceKm.toFixed(1)} km</strong> away · Load{' '}
                          <strong>
                            {cand.driver.activeDeliveryCount +
                              cand.driver.pendingOfferCount}
                            /{cand.driver.maxConcurrentDeliveries}
                          </strong>
                        </span>
                        {canAssign ? (
                          <Button
                            size="sm"
                            variant={idx === 0 ? 'primary' : 'outline'}
                            onClick={() =>
                              setOverrideTarget({
                                delivery: selectedDelivery,
                                driver: cand.driver,
                                scoreTotal: scorePct,
                              })
                            }
                          >
                            <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Assign</span>
                          </Button>
                        ) : null}
                      </div>
                    </article>
                  );
                })
              )
            ) : (
              fleetDriversSorted.map((drv) => {
                const name = drv.user?.name ?? `Driver ${drv.id.slice(-4)}`;
                const canManual = canAssign && drv.isVerified;
                return (
                  <article
                    key={drv.id}
                    className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                          {name}
                        </p>
                        <p className="truncate text-[11px] text-[var(--text-muted)]">
                          {drv.hubName ?? 'Hub'} ·{' '}
                          <span className="font-mono">
                            {drv.vehiclePlate ?? 'Unassigned'}
                          </span>
                        </p>
                      </div>
                      <Badge
                        variant={
                          drv.availabilityStatus === 'AVAILABLE'
                            ? 'success'
                            : drv.availabilityStatus === 'ON_BREAK'
                              ? 'warning'
                              : 'neutral'
                        }
                      >
                        {drv.availabilityStatus}
                      </Badge>
                    </div>
                    <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                      <span className="tabular-nums">
                        Load {drv.activeDeliveryCount}/{drv.maxConcurrentDeliveries} ·{' '}
                        {Math.round(drv.reliabilityScore * 100)}% reliable
                      </span>
                      {canManual ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setOverrideTarget({
                              delivery: selectedDelivery,
                              driver: drv,
                            })
                          }
                        >
                          <span>Override</span>
                        </Button>
                      ) : (
                        <Badge variant="warning">
                          {drv.isVerified ? 'View Only' : 'Unverified'}
                        </Badge>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      {/* Manual Assignment / Override Dialog */}
      <Dialog
        open={Boolean(overrideTarget)}
        onClose={() => {
          setOverrideTarget(null);
          setOverrideReason('');
        }}
        title="Confirm Manual Assignment"
        description={
          overrideTarget
            ? `Directly assign ${overrideTarget.delivery.externalReferenceId ?? overrideTarget.delivery.trackingToken.slice(0, 10)} to ${overrideTarget.driver.user?.name ?? 'driver'}. This bypasses the 45-second offer step and logs an audit entry.`
            : undefined
        }
        footer={
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setOverrideTarget(null);
                setOverrideReason('');
              }}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              isLoading={isManualAssigning}
              onClick={() => void handleConfirmManualAssign()}
            >
              <UserCheck className="h-4 w-4" aria-hidden="true" />
              <span>Confirm Assignment</span>
            </Button>
          </>
        }
      >
        {overrideTarget ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--text-primary)]">
                  {overrideTarget.driver.user?.name ?? 'Selected Driver'}
                </span>
                {overrideTarget.scoreTotal !== undefined ? (
                  <Badge variant="success">Match Score {overrideTarget.scoreTotal}</Badge>
                ) : (
                  <Badge variant="warning">Manual Override</Badge>
                )}
              </div>
              <p className="mt-1 text-[var(--text-secondary)]">
                Load: {overrideTarget.driver.activeDeliveryCount}/
                {overrideTarget.driver.maxConcurrentDeliveries} · Vehicle:{' '}
                <span className="font-mono">
                  {overrideTarget.driver.vehiclePlate ?? 'None'}
                </span>
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="manual-override-reason"
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Override Reason (optional, recorded in Audit Log)
              </label>
              <textarea
                id="manual-override-reason"
                rows={3}
                maxLength={300}
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="e.g. Urgent SLA request, rider already parked near pickup"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/20"
              />
            </div>

            {manualError ? (
              <Alert variant="danger">
                {normalizeApiError(manualError).message}
              </Alert>
            ) : null}
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
