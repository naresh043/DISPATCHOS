import { zodResolver } from '@hookform/resolvers/zod';
import {
  PERMISSIONS,
  createHubSchema,
  hasPermissionInList,
  type HubDto,
} from '@dispatchos/shared';
import { Activity, MapPin, Plus, Radar, Search, Warehouse } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Alert } from '@/shared/components/feedback/Alert';
import { Skeleton } from '@/shared/components/feedback/Skeleton';
import { PageHeader } from '@/shared/components/layout/PageHeader';
import { LeafletMap } from '@/shared/components/maps/LeafletMap';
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
import { Input } from '@/shared/components/ui/Input';
import { Label } from '@/shared/components/ui/Label';
import { StatCard } from '@/shared/components/ui/StatCard';
import { pushToast } from '@/shared/notifications/toastSlice';
import { normalizeApiError } from '@/shared/api/baseApi';
import {
  useCreateHubMutation,
  useGetHubsQuery,
  useUpdateHubMutation,
} from '@/shared/api/fleetApi';

const hubFormSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,24}$/, 'Use 2–24 uppercase letters, numbers, - or _'),
  address: z.string().trim().min(5).max(300),
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  serviceRadiusKm: z.coerce.number().positive().max(250),
  isActive: z.boolean(),
});

type HubFormValues = z.infer<typeof hubFormSchema>;

const DEFAULT_LAT = 12.9716;
const DEFAULT_LNG = 77.5946;

export function HubsPage() {
  const dispatch = useAppDispatch();
  const session = useAppSelector((state) => state.auth.session);
  const canWrite = session
    ? hasPermissionInList(session.permissions, PERMISSIONS.HUBS_WRITE)
    : false;

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingHub, setEditingHub] = useState<HubDto | null>(null);
  const [search, setSearch] = useState('');

  const { data, isLoading, error } = useGetHubsQuery({
    page: 1,
    limit: 100,
    ...(search.trim() ? { search: search.trim() } : {}),
  });
  const [createHub, { isLoading: isCreating, error: createError }] =
    useCreateHubMutation();
  const [updateHub, { isLoading: isUpdating, error: updateError }] =
    useUpdateHubMutation();

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<HubFormValues>({
    resolver: zodResolver(hubFormSchema),
    defaultValues: {
      name: '',
      code: '',
      address: '',
      latitude: DEFAULT_LAT,
      longitude: DEFAULT_LNG,
      serviceRadiusKm: 12,
      isActive: true,
    },
  });

  const watchedLat = watch('latitude');
  const watchedLng = watch('longitude');
  const watchedRadiusKm = watch('serviceRadiusKm');

  const mapMarkers = useMemo(
    () =>
      (data?.items ?? []).map((hub) => ({
        id: hub.id,
        lat: hub.location.coordinates[1],
        lng: hub.location.coordinates[0],
        label: `${hub.name} (${hub.code})`,
        color: hub.isActive ? '#4f46e5' : '#64748b',
        kind: 'hub' as const,
        radiusMeters: hub.serviceRadiusKm * 1000,
      })),
    [data]
  );

  const mapCenter: [number, number] = useMemo(() => {
    const first = data?.items[0];
    return first
      ? [first.location.coordinates[1], first.location.coordinates[0]]
      : [DEFAULT_LAT, DEFAULT_LNG];
  }, [data]);

  const openCreate = () => {
    setEditingHub(null);
    reset({
      name: '',
      code: '',
      address: '',
      latitude: mapCenter[0],
      longitude: mapCenter[1],
      serviceRadiusKm: 12,
      isActive: true,
    });
    setDialogOpen(true);
  };

  const openEdit = (hub: HubDto) => {
    setEditingHub(hub);
    reset({
      name: hub.name,
      code: hub.code,
      address: hub.address,
      latitude: hub.location.coordinates[1],
      longitude: hub.location.coordinates[0],
      serviceRadiusKm: hub.serviceRadiusKm,
      isActive: hub.isActive,
    });
    setDialogOpen(true);
  };

  const onSubmit = async (values: HubFormValues) => {
    const payload = createHubSchema.parse({
      name: values.name,
      code: values.code,
      address: values.address,
      location: {
        type: 'Point',
        coordinates: [Number(values.longitude), Number(values.latitude)],
      },
      serviceRadiusKm: Number(values.serviceRadiusKm),
      isActive: values.isActive,
    });

    try {
      if (editingHub) {
        await updateHub({ id: editingHub.id, body: payload }).unwrap();
        dispatch(pushToast({ title: 'Hub updated', variant: 'success' }));
      } else {
        await createHub(payload).unwrap();
        dispatch(pushToast({ title: 'Hub created', variant: 'success' }));
      }
      setDialogOpen(false);
    } catch {
      // Displayed inline via mutation error
    }
  };

  const activeCount = (data?.items ?? []).filter((h) => h.isActive).length;
  const avgRadius =
    data && data.items.length > 0
      ? (
          data.items.reduce((acc, h) => acc + h.serviceRadiusKm, 0) / data.items.length
        ).toFixed(1)
      : '0';
  const mutationError = editingHub ? updateError : createError;

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<Warehouse className="h-5 w-5" aria-hidden="true" />}
        title="Delivery Hubs"
        description="Physical dispatch stations with GeoJSON coordinates and service radii."
        actions={
          canWrite ? (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add Hub</span>
            </Button>
          ) : null
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Total Hubs"
          value={data?.total ?? 0}
          hint="Configured dispatch nodes"
          icon={<Warehouse className="h-5 w-5" />}
          tone="indigo"
        />
        <StatCard
          label="Active Hubs"
          value={activeCount}
          hint="Accepting deliveries now"
          icon={<Activity className="h-5 w-5" />}
          tone="emerald"
        />
        <StatCard
          label="Avg Service Radius"
          value={`${avgRadius} km`}
          hint="OpenStreetMap + Leaflet"
          icon={<Radar className="h-5 w-5" />}
          tone="amber"
        />
      </div>

      <Card className="overflow-hidden">
        <CardHeader>
          <CardTitle as="h2">Hub Network Map</CardTitle>
          <CardDescription>
            Each shaded ring visualizes the hub&apos;s live service radius.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-3 sm:p-4">
          <LeafletMap
            center={mapCenter}
            zoom={11}
            markers={mapMarkers}
            className="h-[320px] sm:h-[380px]"
            ariaLabel="Hub network map"
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle as="h2">Hubs Directory</CardTitle>
            <CardDescription>
              {data ? `${data.total} hub(s) in scope` : 'Loading hubs'}
            </CardDescription>
          </div>
          <div className="relative w-full sm:w-72">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, code, or address..."
              aria-label="Search hubs"
              className="pl-10"
            />
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2.5">
              <Skeleton className="h-12 w-full rounded-xl" />
              <Skeleton className="h-12 w-full rounded-xl" />
            </div>
          ) : error ? (
            <Alert variant="danger">{normalizeApiError(error).message}</Alert>
          ) : !data || data.items.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-[var(--border-strong)] py-10 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                <Warehouse className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold">No hubs created yet</p>
                <p className="text-xs text-[var(--text-muted)]">
                  Add your first dispatch hub to define zones and assign riders.
                </p>
              </div>
              {canWrite ? (
                <Button size="sm" onClick={openCreate}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Create your first hub</span>
                </Button>
              ) : null}
            </div>
          ) : (
            <div
              className="responsive-table-wrap"
              role="region"
              tabIndex={0}
              aria-label="Delivery hubs table"
            >
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>Hub</th>
                    <th>Code</th>
                    <th>Coordinates</th>
                    <th>Radius</th>
                    <th>Status</th>
                    {canWrite ? <th className="text-right">Actions</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((hub) => (
                    <tr key={hub.id}>
                      <td>
                        <div>
                          <p className="font-semibold text-[var(--text-primary)]">{hub.name}</p>
                          <p className="text-xs text-[var(--text-muted)]">{hub.address}</p>
                        </div>
                      </td>
                      <td data-label="Code" className="font-mono text-xs font-semibold">
                        {hub.code}
                      </td>
                      <td
                        data-label="Coords"
                        className="tabular-nums font-mono text-xs text-[var(--text-secondary)]"
                      >
                        {hub.location.coordinates[1].toFixed(4)},{' '}
                        {hub.location.coordinates[0].toFixed(4)}
                      </td>
                      <td data-label="Radius" className="tabular-nums font-medium">
                        {hub.serviceRadiusKm} km
                      </td>
                      <td data-label="Status">
                        <Badge variant={hub.isActive ? 'success' : 'neutral'}>
                          {hub.isActive ? 'ACTIVE' : 'INACTIVE'}
                        </Badge>
                      </td>
                      {canWrite ? (
                        <td data-label="Action" className="text-right">
                          <Button size="sm" variant="outline" onClick={() => openEdit(hub)}>
                            Edit
                          </Button>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={editingHub ? 'Edit Hub' : 'Create Delivery Hub'}
        description="Click the map below to place the hub pin precisely."
        className="max-w-2xl"
      >
        <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
          {mutationError ? (
            <Alert variant="danger">{normalizeApiError(mutationError).message}</Alert>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="hub-name" required>
                Hub name
              </Label>
              <Input id="hub-name" hasError={Boolean(errors.name)} {...register('name')} />
              {errors.name ? (
                <p className="text-xs text-[var(--status-danger)]">{errors.name.message}</p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hub-code" required>
                Hub code
              </Label>
              <Input
                id="hub-code"
                placeholder="BLR-IND-01"
                className="font-mono"
                hasError={Boolean(errors.code)}
                {...register('code')}
              />
              {errors.code ? (
                <p className="text-xs text-[var(--status-danger)]">{errors.code.message}</p>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="hub-address" required>
              Street address
            </Label>
            <Input
              id="hub-address"
              hasError={Boolean(errors.address)}
              {...register('address')}
            />
            {errors.address ? (
              <p className="text-xs text-[var(--status-danger)]">{errors.address.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <p className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
              <MapPin className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
              Click anywhere on the map to set hub coordinates
            </p>
            <LeafletMap
              center={[
                Number.isFinite(Number(watchedLat)) ? Number(watchedLat) : DEFAULT_LAT,
                Number.isFinite(Number(watchedLng)) ? Number(watchedLng) : DEFAULT_LNG,
              ]}
              zoom={12}
              interactiveCursor="crosshair"
              className="h-[230px]"
              markers={[
                {
                  id: 'draft-hub',
                  lat: Number(watchedLat) || DEFAULT_LAT,
                  lng: Number(watchedLng) || DEFAULT_LNG,
                  label: 'Selected Hub Location',
                  color: '#059669',
                  kind: 'hub',
                  radiusMeters: (Number(watchedRadiusKm) || 10) * 1000,
                },
              ]}
              onMapClick={(lat, lng) => {
                setValue('latitude', lat, { shouldValidate: true });
                setValue('longitude', lng, { shouldValidate: true });
              }}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="hub-lat" required>
                Latitude
              </Label>
              <Input
                id="hub-lat"
                type="number"
                step="0.000001"
                className="font-mono text-xs"
                {...register('latitude')}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hub-lng" required>
                Longitude
              </Label>
              <Input
                id="hub-lng"
                type="number"
                step="0.000001"
                className="font-mono text-xs"
                {...register('longitude')}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hub-radius" required>
                Radius (km)
              </Label>
              <Input
                id="hub-radius"
                type="number"
                step="0.5"
                min="0.5"
                max="250"
                {...register('serviceRadiusKm')}
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 text-sm">
            <input type="checkbox" className="h-4 w-4 rounded" {...register('isActive')} />
            <span>Hub is active and accepting deliveries</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={isCreating || isUpdating}>
              {editingHub ? 'Save Changes' : 'Create Hub'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
