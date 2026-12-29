import {
  ArrowRight,
  Bike,
  CheckCircle2,
  Circle,
  PackagePlus,
  Pentagon,
  Radar,
  Route,
  Settings,
  ShieldCheck,
  Users,
  Warehouse,
} from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { PERMISSIONS, hasPermissionInList } from '@dispatchos/shared';
import { useAppSelector } from '@/app/hooks';
import { LeafletMap } from '@/shared/components/maps/LeafletMap';
import { Badge } from '@/shared/components/ui/Badge';
import { buttonVariants } from '@/shared/components/ui/Button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/Card';
import { StatCard } from '@/shared/components/ui/StatCard';
import {
  useGetDriversQuery,
  useGetHubsQuery,
  useGetVehiclesQuery,
  useGetZonesQuery,
} from '@/shared/api/fleetApi';
import { useGetMembersQuery } from '@/shared/api/organizationApi';

const ZONE_COLORS = ['#4f46e5', '#059669', '#d97706', '#e11d48', '#0284c7'];

const NEXT_MODULES = [
  {
    Icon: ShieldCheck,
    title: 'Proof of Delivery (OTP)',
    phase: 'Phase 7 · Next',
    description: 'Hashed 6-digit OTP, photo/signature upload & COD settlement.',
  },
  {
    Icon: Radar,
    title: 'Billing & Subscriptions',
    phase: 'Phase 8',
    description: 'Plan quotas, usage counters & HMAC-verified sandbox billing.',
  },
  {
    Icon: PackagePlus,
    title: 'Analytics & SLA Reports',
    phase: 'Phase 9',
    description: 'Recharts SLA compliance, delivery funnel & driver scorecards.',
  },
  {
    Icon: Route,
    title: 'E2E & Deployment',
    phase: 'Phase 10',
    description: 'Playwright full-lifecycle E2E, OpenAPI docs & CI/CD release.',
  },
] as const;

export function BusinessOverviewPage() {
  const session = useAppSelector((state) => state.auth.session);
  const org = session?.activeOrganization;
  const canReadMembers = session
    ? hasPermissionInList(session.permissions, PERMISSIONS.MEMBERS_READ)
    : false;
  const canReadHubs = session
    ? hasPermissionInList(session.permissions, PERMISSIONS.HUBS_READ)
    : false;
  const canReadZones = session
    ? hasPermissionInList(session.permissions, PERMISSIONS.ZONES_READ)
    : false;
  const canReadDrivers = session
    ? hasPermissionInList(session.permissions, PERMISSIONS.DRIVERS_READ)
    : false;
  const canReadDispatch = session
    ? hasPermissionInList(session.permissions, PERMISSIONS.DISPATCH_READ)
    : false;

  const { data: hubsData } = useGetHubsQuery({ page: 1, limit: 100 }, { skip: !canReadHubs });
  const { data: zonesData } = useGetZonesQuery({ page: 1, limit: 100 }, { skip: !canReadZones });
  const { data: driversData } = useGetDriversQuery(
    { page: 1, limit: 100 },
    { skip: !canReadDrivers }
  );
  const { data: vehiclesData } = useGetVehiclesQuery(
    { page: 1, limit: 100 },
    { skip: !canReadDrivers }
  );
  const { data: membersData } = useGetMembersQuery(
    { page: 1, limit: 50 },
    { skip: !canReadMembers }
  );

  const activeHubs = useMemo(
    () => (hubsData?.items ?? []).filter((h) => h.isActive).length,
    [hubsData]
  );
  const activeZones = useMemo(
    () => (zonesData?.items ?? []).filter((z) => z.isActive).length,
    [zonesData]
  );
  const availableDrivers = useMemo(
    () =>
      (driversData?.items ?? []).filter((d) => d.availabilityStatus === 'AVAILABLE')
        .length,
    [driversData]
  );
  const verifiedDrivers = useMemo(
    () => (driversData?.items ?? []).filter((d) => d.isVerified).length,
    [driversData]
  );

  const mapCenter: [number, number] = useMemo(() => {
    const first = hubsData?.items[0];
    return first
      ? [first.location.coordinates[1], first.location.coordinates[0]]
      : [12.9716, 77.5946];
  }, [hubsData]);

  const mapMarkers = useMemo(
    () =>
      (hubsData?.items ?? []).map((hub) => ({
        id: hub.id,
        lat: hub.location.coordinates[1],
        lng: hub.location.coordinates[0],
        label: `${hub.name} (${hub.code})`,
        color: hub.isActive ? '#4f46e5' : '#64748b',
        radiusMeters: hub.serviceRadiusKm * 1000,
      })),
    [hubsData]
  );

  const mapPolygons = useMemo(
    () =>
      (zonesData?.items ?? []).map((zone, idx) => ({
        id: zone.id,
        label: `${zone.name} · ${zone.slaMinutes}m SLA`,
        geometry: zone.geometry,
        color: ZONE_COLORS[idx % ZONE_COLORS.length],
        active: zone.isActive,
      })),
    [zonesData]
  );

  const checklist = [
    { label: 'Organization workspace active', done: Boolean(org), to: '/app/settings' },
    { label: 'Create at least one dispatch hub', done: (hubsData?.total ?? 0) > 0, to: '/app/hubs' },
    { label: 'Draw a geofenced delivery zone', done: (zonesData?.total ?? 0) > 0, to: '/app/zones' },
    { label: 'Register a vehicle', done: (vehiclesData?.total ?? 0) > 0, to: '/app/drivers' },
    { label: 'Onboard & verify a delivery partner', done: verifiedDrivers > 0, to: '/app/drivers' },
  ];
  const completedSteps = checklist.filter((c) => c.done).length;
  const readinessPct = Math.round((completedSteps / checklist.length) * 100);

  return (
    <div className="space-y-6">
      {/* Executive Welcome Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-sm)] sm:p-7">
        <div
          className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-indigo-500/12 blur-3xl dark:bg-indigo-500/20"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 left-10 h-48 w-48 rounded-full bg-emerald-500/10 blur-3xl dark:bg-emerald-500/16"
          aria-hidden="true"
        />

        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={org?.status === 'ACTIVE' ? 'success' : 'warning'} className="gap-1.5">
                <span className="status-pulse-dot h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                {org?.status ?? 'WORKSPACE'}
              </Badge>
              {org ? (
                <Badge variant="info">{org.role.replace(/_/g, ' ')}</Badge>
              ) : null}
            </div>
            <h1 className="font-[family-name:var(--font-display)] text-[clamp(1.5rem,1.2rem+1.2vw,2.1rem)] font-extrabold tracking-tight">
              {org?.name ?? 'Business Workspace'}
            </h1>
            <p className="max-w-xl text-sm text-[var(--text-secondary)]">
              Live overview of your hubs, geofenced zones, fleet readiness, and team access.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {canReadDispatch ? (
              <Link to="/app/dispatch" className={buttonVariants({ variant: 'primary', size: 'md' })}>
                <Radar className="h-4 w-4" aria-hidden="true" />
                <span>Dispatch Console</span>
              </Link>
            ) : null}
            {canReadHubs ? (
              <Link to="/app/deliveries" className={buttonVariants({ variant: canReadDispatch ? 'outline' : 'primary', size: 'md' })}>
                <PackagePlus className="h-4 w-4" aria-hidden="true" />
                <span>Deliveries</span>
              </Link>
            ) : null}
            {canReadHubs ? (
              <Link to="/app/hubs" className={buttonVariants({ variant: 'outline', size: 'md' })}>
                <Warehouse className="h-4 w-4" aria-hidden="true" />
                <span>Hubs</span>
              </Link>
            ) : null}
            {canReadZones ? (
              <Link to="/app/zones" className={buttonVariants({ variant: 'outline', size: 'md' })}>
                <Pentagon className="h-4 w-4" aria-hidden="true" />
                <span>Draw Zones</span>
              </Link>
            ) : null}
            <Link to="/app/settings" className={buttonVariants({ variant: 'ghost', size: 'md' })}>
              <Settings className="h-4 w-4" aria-hidden="true" />
              <span>Settings</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Bento KPI Strip (100% Real API Data) */}
      <section aria-label="Workspace metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Dispatch Hubs"
          value={hubsData?.total ?? 0}
          hint={`${activeHubs} active station${activeHubs === 1 ? '' : 's'}`}
          icon={<Warehouse className="h-5 w-5" />}
          tone="indigo"
        />
        <StatCard
          label="Geofenced Zones"
          value={zonesData?.total ?? 0}
          hint={`${activeZones} active polygon${activeZones === 1 ? '' : 's'}`}
          icon={<Pentagon className="h-5 w-5" />}
          tone="emerald"
        />
        <StatCard
          label="Fleet Drivers"
          value={driversData?.total ?? 0}
          hint={`${availableDrivers} available · ${verifiedDrivers} verified`}
          icon={<Bike className="h-5 w-5" />}
          tone="amber"
        />
        <StatCard
          label="Team Members"
          value={canReadMembers ? membersData?.total ?? 0 : '—'}
          hint={
            vehiclesData
              ? `${vehiclesData.total} registered vehicle${vehiclesData.total === 1 ? '' : 's'}`
              : 'RBAC-protected roster'
          }
          icon={<Users className="h-5 w-5" />}
          tone="rose"
        />
      </section>

      {/* Map + Launch Readiness Split */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="overflow-hidden lg:col-span-7 xl:col-span-8">
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle as="h2">Live Hub &amp; Zone Coverage</CardTitle>
              <CardDescription>
                Real GeoJSON polygons and service radii from your database.
              </CardDescription>
            </div>
            {canReadZones ? (
              <Link
                to="/app/zones"
                className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--accent-primary)] hover:underline"
              >
                <span>Open Editor</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ) : null}
          </CardHeader>
          <CardContent className="p-3 sm:p-4">
            <LeafletMap
              center={mapCenter}
              zoom={11}
              markers={mapMarkers}
              polygons={mapPolygons}
              className="h-[320px] sm:h-[360px]"
              ariaLabel="Organization hub and geofenced zone coverage map"
            />
          </CardContent>
        </Card>

        <Card className="flex flex-col lg:col-span-5 xl:col-span-4">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle as="h2">Launch Readiness</CardTitle>
              <Badge variant={readinessPct === 100 ? 'success' : 'info'}>
                {readinessPct}%
              </Badge>
            </div>
            <CardDescription>
              {completedSteps} of {checklist.length} operational prerequisites ready.
            </CardDescription>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-muted)]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all duration-300"
                style={{ width: `${readinessPct}%` }}
              />
            </div>
          </CardHeader>
          <CardContent className="flex-1 space-y-2.5">
            {checklist.map((item) => (
              <Link
                key={item.label}
                to={item.to}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] px-3.5 py-2.5 text-sm transition-colors hover:border-[var(--accent-primary)]/40 hover:bg-[var(--bg-surface-hover)]"
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  {item.done ? (
                    <CheckCircle2
                      className="h-4.5 w-4.5 shrink-0 text-[var(--accent-secondary)]"
                      aria-hidden="true"
                    />
                  ) : (
                    <Circle
                      className="h-4.5 w-4.5 shrink-0 text-[var(--text-muted)]"
                      aria-hidden="true"
                    />
                  )}
                  <span
                    className={
                      item.done
                        ? 'truncate font-medium text-[var(--text-primary)]'
                        : 'truncate text-[var(--text-secondary)]'
                    }
                  >
                    {item.label}
                  </span>
                </span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              </Link>
            ))}
          </CardContent>
        </Card>
      </section>

      {/* Upcoming Modules Strip */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-[family-name:var(--font-display)] text-sm font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Command Center Roadmap
          </h2>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {NEXT_MODULES.map(({ Icon, title, phase, description }) => (
            <div
              key={title}
              className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)]/70 p-4"
            >
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--bg-muted)] text-[var(--text-secondary)]">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <Badge variant="neutral">{phase}</Badge>
              </div>
              <p className="text-sm font-bold text-[var(--text-primary)]">{title}</p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                {description}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
