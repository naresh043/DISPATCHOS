import {
  PERMISSIONS,
  closePolygonRing,
  hasPermissionInList,
  validatePolygonRing,
  type DeliveryZoneDto,
  type ZoneLookupResultDto,
} from '@dispatchos/shared';
import { Crosshair, Pentagon, RotateCcw, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Alert } from '@/shared/components/feedback/Alert';
import { Skeleton } from '@/shared/components/feedback/Skeleton';
import { PageHeader } from '@/shared/components/layout/PageHeader';
import { LeafletMap, type MapMarkerItem, type MapPolygonItem } from '@/shared/components/maps/LeafletMap';
import { Badge } from '@/shared/components/ui/Badge';
import { Button } from '@/shared/components/ui/Button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/Card';
import { Input } from '@/shared/components/ui/Input';
import { Label } from '@/shared/components/ui/Label';
import { pushToast } from '@/shared/notifications/toastSlice';
import { normalizeApiError } from '@/shared/api/baseApi';
import {
  useCreateZoneMutation,
  useDisableZoneMutation,
  useGetHubsQuery,
  useGetZonesQuery,
  useLazyLookupZoneQuery,
} from '@/shared/api/fleetApi';

const ZONE_PALETTE = ['#4f46e5', '#059669', '#d97706', '#e11d48', '#0284c7'];

function formatCurrency(minor: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
    }).format(minor / 100);
  } catch {
    return `${currency} ${(minor / 100).toFixed(2)}`;
  }
}

export function ZonesPage() {
  const dispatch = useAppDispatch();
  const session = useAppSelector((state) => state.auth.session);
  const canWrite = session
    ? hasPermissionInList(session.permissions, PERMISSIONS.ZONES_WRITE)
    : false;
  const currency = 'INR';

  const [mode, setMode] = useState<'view' | 'draw' | 'lookup'>('view');
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [draftVertices, setDraftVertices] = useState<[number, number][]>([]);
  const [name, setName] = useState('');
  const [hubId, setHubId] = useState('');
  const [baseFeeMinor, setBaseFeeMinor] = useState('4000');
  const [perKmFeeMinor, setPerKmFeeMinor] = useState('1200');
  const [slaMinutes, setSlaMinutes] = useState('45');
  const [lookupPin, setLookupPin] = useState<[number, number] | null>(null);
  const [lookupResult, setLookupResult] = useState<ZoneLookupResultDto | null>(null);
  const [geometryError, setGeometryError] = useState<string | null>(null);

  const { data: hubsData } = useGetHubsQuery({ page: 1, limit: 100 });
  const { data: zonesData, isLoading, error } = useGetZonesQuery({
    page: 1,
    limit: 100,
  });
  const [createZone, { isLoading: isCreating, error: createError }] =
    useCreateZoneMutation();
  const [disableZone, { isLoading: isDisabling }] = useDisableZoneMutation();
  const [triggerLookup, { isFetching: isLookingUp, error: lookupError }] =
    useLazyLookupZoneQuery();

  const hubNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const hub of hubsData?.items ?? []) {
      map.set(hub.id, `${hub.name} (${hub.code})`);
    }
    return map;
  }, [hubsData]);

  const effectiveHubId = hubId || hubsData?.items[0]?.id || '';

  const mapCenter: [number, number] = useMemo(() => {
    const firstHub = hubsData?.items[0];
    return firstHub
      ? [firstHub.location.coordinates[1], firstHub.location.coordinates[0]]
      : [12.9716, 77.5946];
  }, [hubsData]);

  const mapPolygons: MapPolygonItem[] = useMemo(
    () =>
      (zonesData?.items ?? []).map((zone, idx) => ({
        id: zone.id,
        label: `${zone.name} (${zone.slaMinutes}m SLA)`,
        geometry: zone.geometry,
        color: ZONE_PALETTE[idx % ZONE_PALETTE.length],
        active: zone.isActive,
        selected: zone.id === selectedZoneId,
      })),
    [zonesData, selectedZoneId]
  );

  const mapMarkers: MapMarkerItem[] = useMemo(() => {
    const items: MapMarkerItem[] = (hubsData?.items ?? []).map((hub) => ({
      id: hub.id,
      lat: hub.location.coordinates[1],
      lng: hub.location.coordinates[0],
      label: `${hub.name} (${hub.code})`,
      color: '#4f46e5',
      kind: 'hub' as const,
      radiusMeters: hub.serviceRadiusKm * 1000,
    }));
    if (lookupPin) {
      items.push({
        id: 'lookup-pin',
        lat: lookupPin[0],
        lng: lookupPin[1],
        label: lookupResult?.matched
          ? `Matched: ${lookupResult.zone?.name ?? ''}`
          : 'Outside active zones',
        color: lookupResult?.matched ? '#059669' : '#e11d48',
        kind: 'dropoff' as const,
      });
    }
    return items;
  }, [hubsData, lookupPin, lookupResult]);

  const handleMapClick = async (lat: number, lng: number) => {
    if (mode === 'draw' && canWrite) {
      const nextPt: [number, number] = [lng, lat];
      const duplicateIdx = draftVertices.findIndex(
        ([vx, vy]) => Math.abs(vx - lng) < 1e-4 && Math.abs(vy - lat) < 1e-4
      );
      if (duplicateIdx !== -1) {
        if (duplicateIdx === 0 && draftVertices.length >= 3) {
          dispatch(
            pushToast({
              title: 'Boundary ready — click Save Zone to close the polygon.',
              variant: 'info',
            })
          );
        } else {
          dispatch(
            pushToast({
              title: 'Point already placed — click a new spot along the perimeter.',
              variant: 'warning',
            })
          );
        }
        return;
      }
      setGeometryError(null);
      setDraftVertices((prev) => [...prev, nextPt]);
      return;
    }
    if (mode === 'lookup') {
      setLookupPin([lat, lng]);
      try {
        const res = await triggerLookup({ lat, lng }).unwrap();
        setLookupResult(res);
      } catch {
        setLookupResult(null);
      }
    }
  };

  const handleSaveZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveHubId || draftVertices.length < 3 || !name.trim()) return;
    const closedRing = closePolygonRing(draftVertices);
    const check = validatePolygonRing(closedRing);
    if (!check.valid) {
      setGeometryError(check.reason);
      return;
    }
    setGeometryError(null);
    try {
      await createZone({
        hubId: effectiveHubId,
        name: name.trim(),
        geometry: {
          type: 'Polygon',
          coordinates: [closedRing],
        },
        baseFeeMinor: Number(baseFeeMinor),
        perKmFeeMinor: Number(perKmFeeMinor),
        slaMinutes: Number(slaMinutes),
        isActive: true,
      }).unwrap();
      dispatch(pushToast({ title: 'Delivery zone created', variant: 'success' }));
      setDraftVertices([]);
      setName('');
      setGeometryError(null);
      setMode('view');
    } catch {
      // Displayed via createError
    }
  };

  const handleDisable = async (zone: DeliveryZoneDto) => {
    try {
      await disableZone(zone.id).unwrap();
      dispatch(pushToast({ title: `Disabled "${zone.name}"`, variant: 'info' }));
    } catch (err) {
      dispatch(pushToast({ title: normalizeApiError(err).message, variant: 'danger' }));
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<Pentagon className="h-5 w-5" aria-hidden="true" />}
        title="Geofenced Zones"
        description="Draw GeoJSON polygon boundaries with base fees, per-km pricing, and SLA targets."
        actions={
          <>
            <Button
              variant={mode === 'lookup' ? 'primary' : 'outline'}
              size="sm"
              onClick={() => {
                setMode(mode === 'lookup' ? 'view' : 'lookup');
                setDraftVertices([]);
              }}
            >
              <Crosshair className="h-4 w-4" aria-hidden="true" />
              <span>{mode === 'lookup' ? 'Stop Testing' : 'Test Point in Zone'}</span>
            </Button>
            {canWrite ? (
              <Button
                variant={mode === 'draw' ? 'primary' : 'outline'}
                size="sm"
                onClick={() => {
                  setMode(mode === 'draw' ? 'view' : 'draw');
                  setLookupResult(null);
                  setLookupPin(null);
                }}
              >
                <Pentagon className="h-4 w-4" aria-hidden="true" />
                <span>{mode === 'draw' ? 'Cancel Drawing' : 'Draw New Zone'}</span>
              </Button>
            ) : null}
          </>
        }
      />

      {mode === 'draw' ? (
        <Alert variant="info">
          Click at least <strong>3 points</strong> on the map to outline the polygon boundary.
          The ring closes automatically on save. ({draftVertices.length} point
          {draftVertices.length === 1 ? '' : 's'} placed)
        </Alert>
      ) : mode === 'lookup' ? (
        <Alert variant="info">
          Click anywhere on the map to run a server-side <code>$geoIntersects</code> lookup (
          <code>GET /api/v1/zones/lookup</code>).
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="overflow-hidden lg:col-span-7 xl:col-span-8">
          <CardHeader>
            <CardTitle as="h2">Interactive Zone Map</CardTitle>
            <CardDescription>
              {mode === 'draw'
                ? 'Drawing mode active — click vertices around the service area.'
                : mode === 'lookup'
                  ? 'Lookup mode active — tap any point to check live zone coverage.'
                  : 'Hover any polygon to inspect zone name and SLA.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 p-3 sm:p-4">
            <LeafletMap
              center={mapCenter}
              zoom={12}
              markers={mapMarkers}
              polygons={mapPolygons}
              draftVertices={draftVertices}
              onMapClick={handleMapClick}
              interactiveCursor={mode === 'view' ? 'grab' : 'crosshair'}
              className="h-[380px] sm:h-[460px]"
              ariaLabel="Geofenced delivery zones map"
            />

            {mode === 'draw' ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={draftVertices.length === 0}
                  onClick={() => setDraftVertices((prev) => prev.slice(0, -1))}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Undo Vertex</span>
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={draftVertices.length === 0}
                  onClick={() => setDraftVertices([])}
                >
                  Clear All
                </Button>
              </div>
            ) : null}

            {lookupError ? (
              <Alert variant="danger">{normalizeApiError(lookupError).message}</Alert>
            ) : null}

            {mode === 'lookup' && (isLookingUp || lookupResult) ? (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-3.5 text-sm">
                {isLookingUp ? (
                  <p className="text-[var(--text-secondary)]">
                    Checking point against active zones...
                  </p>
                ) : lookupResult?.matched && lookupResult.zone ? (
                  <div className="space-y-1">
                    <p className="font-semibold text-[var(--status-success)]">
                      Covered by {lookupResult.zone.name}
                    </p>
                    <p className="tabular-nums text-xs text-[var(--text-secondary)]">
                      Hub: {lookupResult.hub?.name ?? lookupResult.zone.hubId} · Base:{' '}
                      {formatCurrency(lookupResult.zone.baseFeeMinor, currency)} · Per km:{' '}
                      {formatCurrency(lookupResult.zone.perKmFeeMinor, currency)} · SLA:{' '}
                      {lookupResult.zone.slaMinutes} min
                    </p>
                  </div>
                ) : (
                  <p className="font-medium text-[var(--status-danger)]">
                    Outside all active delivery zones.
                  </p>
                )}
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5 xl:col-span-4">
          <CardHeader>
            <CardTitle as="h2">
              {mode === 'draw' ? 'New Zone Details' : 'Zone Directory'}
            </CardTitle>
            <CardDescription>
              {mode === 'draw'
                ? 'Fees are stored in minor units (paise/cents).'
                : `${zonesData?.total ?? 0} zone(s) configured`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {mode === 'draw' && canWrite ? (
              <form className="space-y-4" onSubmit={handleSaveZone}>
                {geometryError ? (
                  <Alert variant="warning">{geometryError}</Alert>
                ) : null}
                {createError ? (
                  <Alert variant="danger">{normalizeApiError(createError).message}</Alert>
                ) : null}

                {!hubsData?.items.length ? (
                  <Alert variant="warning">
                    Create at least one Hub before saving a delivery zone.
                  </Alert>
                ) : null}

                <div className="space-y-1.5">
                  <Label htmlFor="zone-name" required>
                    Zone name
                  </Label>
                  <Input
                    id="zone-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Indiranagar Core"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="zone-hub" required>
                    Assigned hub
                  </Label>
                  <select
                    id="zone-hub"
                    value={effectiveHubId}
                    onChange={(e) => setHubId(e.target.value)}
                    className="flex h-10 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
                  >
                    {(hubsData?.items ?? []).map((hub) => (
                      <option key={hub.id} value={hub.id}>
                        {hub.name} ({hub.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="zone-base-fee" required>
                      Base (paise)
                    </Label>
                    <Input
                      id="zone-base-fee"
                      type="number"
                      min="0"
                      className="tabular-nums"
                      value={baseFeeMinor}
                      onChange={(e) => setBaseFeeMinor(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="zone-km-fee" required>
                      Per km (paise)
                    </Label>
                    <Input
                      id="zone-km-fee"
                      type="number"
                      min="0"
                      className="tabular-nums"
                      value={perKmFeeMinor}
                      onChange={(e) => setPerKmFeeMinor(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="zone-sla" required>
                    SLA target (minutes)
                  </Label>
                  <Input
                    id="zone-sla"
                    type="number"
                    min="10"
                    max="10080"
                    className="tabular-nums"
                    value={slaMinutes}
                    onChange={(e) => setSlaMinutes(e.target.value)}
                  />
                </div>

                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  isLoading={isCreating}
                  disabled={draftVertices.length < 3 || !effectiveHubId || !name.trim()}
                >
                  Save Zone ({draftVertices.length} pts)
                </Button>
              </form>
            ) : isLoading ? (
              <div className="space-y-2.5">
                <Skeleton className="h-20 w-full rounded-xl" />
                <Skeleton className="h-20 w-full rounded-xl" />
              </div>
            ) : error ? (
              <Alert variant="danger">{normalizeApiError(error).message}</Alert>
            ) : !zonesData || zonesData.items.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border-strong)] p-6 text-center text-sm text-[var(--text-secondary)]">
                No delivery zones yet. Click <strong>Draw New Zone</strong> to map your first
                geofence.
              </div>
            ) : (
              <div className="space-y-3">
                {zonesData.items.map((zone, idx) => {
                  const isSelected = zone.id === selectedZoneId;
                  return (
                    <div
                      key={zone.id}
                      onClick={() => setSelectedZoneId(isSelected ? null : zone.id)}
                      className={`cursor-pointer rounded-xl border p-3.5 transition-all duration-150 ${
                        isSelected
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]/50 shadow-[var(--shadow-xs)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{
                              backgroundColor: ZONE_PALETTE[idx % ZONE_PALETTE.length],
                            }}
                          />
                          <p className="font-semibold leading-tight">{zone.name}</p>
                        </div>
                        <Badge variant={zone.isActive ? 'success' : 'neutral'}>
                          {zone.isActive ? 'ACTIVE' : 'DISABLED'}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        {hubNameMap.get(zone.hubId) ?? 'Hub'}
                      </p>
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                        <span className="tabular-nums font-medium">
                          {formatCurrency(zone.baseFeeMinor, currency)} +{' '}
                          {formatCurrency(zone.perKmFeeMinor, currency)}/km ·{' '}
                          <strong>{zone.slaMinutes}m</strong>
                        </span>
                        {canWrite && zone.isActive ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={isDisabling}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDisable(zone);
                            }}
                            aria-label={`Disable ${zone.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-[var(--status-danger)]" />
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
