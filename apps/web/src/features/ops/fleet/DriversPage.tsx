import {
  MEMBERSHIP_STATUSES,
  PERMISSIONS,
  TENANT_ROLES,
  VEHICLE_STATUSES,
  VEHICLE_TYPES,
  hasPermissionInList,
  type DriverDto,
  type MembershipStatus,
  type VehicleDto,
  type VehicleStatus,
  type VehicleType,
} from '@dispatchos/shared';
import {
  Activity,
  Bike,
  Check,
  Copy,
  Pencil,
  Plus,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Truck,
  UserPlus,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Alert } from '@/shared/components/feedback/Alert';
import { Skeleton } from '@/shared/components/feedback/Skeleton';
import { PageHeader } from '@/shared/components/layout/PageHeader';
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
  useCreateDriverMutation,
  useCreateVehicleMutation,
  useDeleteDriverMutation,
  useGetDriversQuery,
  useGetHubsQuery,
  useGetVehiclesQuery,
  useOnboardDriverMutation,
  useUpdateDriverMembershipStatusMutation,
  useUpdateDriverMutation,
  useUpdateVehicleMutation,
} from '@/shared/api/fleetApi';
import { useGetMembersQuery } from '@/shared/api/organizationApi';

export function DriversPage() {
  const dispatch = useAppDispatch();
  const session = useAppSelector((state) => state.auth.session);
  const canManage = session
    ? hasPermissionInList(session.permissions, PERMISSIONS.DRIVERS_MANAGE)
    : false;

  const [activeTab, setActiveTab] = useState<'drivers' | 'vehicles'>('drivers');
  const [driverDialogOpen, setDriverDialogOpen] = useState(false);
  const [driverMode, setDriverMode] = useState<'onboard' | 'link'>('onboard');
  const [vehicleDialogOpen, setVehicleDialogOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<VehicleDto | null>(null);
  const [statusTarget, setStatusTarget] = useState<{
    driver: DriverDto;
    nextStatus: MembershipStatus;
  } | null>(null);
  const [statusReason, setStatusReason] = useState('');
  const [editingDriver, setEditingDriver] = useState<DriverDto | null>(null);
  const [editHubId, setEditHubId] = useState('');
  const [editVehicleId, setEditVehicleId] = useState('');
  const [editMaxConcurrent, setEditMaxConcurrent] = useState('2');
  const [editVerified, setEditVerified] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<DriverDto | null>(null);
  const [setupLinkModal, setSetupLinkModal] = useState<{
    email: string;
    url: string;
    emailError?: string;
  } | null>(null);
  const [copiedSetupUrl, setCopiedSetupUrl] = useState(false);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [selectedHubId, setSelectedHubId] = useState('');
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [maxConcurrent, setMaxConcurrent] = useState('2');
  const [isVerified, setIsVerified] = useState(true);

  const [plateNumber, setPlateNumber] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType>(VEHICLE_TYPES.BIKE);
  const [maxWeightKg, setMaxWeightKg] = useState('25');
  const [maxVolumeLiters, setMaxVolumeLiters] = useState('60');
  const [vehicleStatus, setVehicleStatus] = useState<VehicleStatus>(
    VEHICLE_STATUSES.ACTIVE
  );

  const { data: hubsData } = useGetHubsQuery({ page: 1, limit: 100 });
  const { data: vehiclesData, isLoading: loadingVehicles, error: vehiclesError } =
    useGetVehiclesQuery({ page: 1, limit: 100 });
  const { data: driversData, isLoading: loadingDrivers, error: driversError } =
    useGetDriversQuery({ page: 1, limit: 100 });
  const { data: membersData } = useGetMembersQuery(
    { page: 1, limit: 100, role: TENANT_ROLES.DELIVERY_PARTNER, status: MEMBERSHIP_STATUSES.ACTIVE },
    { skip: !canManage }
  );

  const [onboardDriver, { isLoading: isOnboarding, error: onboardError }] =
    useOnboardDriverMutation();
  const [createDriver, { isLoading: isLinking, error: linkError }] =
    useCreateDriverMutation();
  const [updateDriver, { isLoading: isUpdatingDriver, error: updateDriverError }] =
    useUpdateDriverMutation();
  const [deleteDriver, { isLoading: isDeletingDriver, error: deleteDriverError }] =
    useDeleteDriverMutation();
  const [updateDriverStatus, { isLoading: isUpdatingStatus, error: statusError }] =
    useUpdateDriverMembershipStatusMutation();
  const [createVehicle, { isLoading: isCreatingVehicle, error: createVehicleError }] =
    useCreateVehicleMutation();
  const [updateVehicle, { isLoading: isUpdatingVehicle, error: updateVehicleError }] =
    useUpdateVehicleMutation();

  const effectiveHubId = selectedHubId || hubsData?.items[0]?.id || '';
  const availablePartnerMembers = useMemo(() => {
    const existingDriverUserIds = new Set(
      (driversData?.items ?? []).map((d) => d.userId)
    );
    return (membersData?.items ?? []).filter(
      (m) => m.userId && !existingDriverUserIds.has(m.userId)
    );
  }, [membersData, driversData]);

  const availableCount = (driversData?.items ?? []).filter(
    (d) => d.availabilityStatus === 'AVAILABLE'
  ).length;
  const verifiedCount = (driversData?.items ?? []).filter((d) => d.isVerified).length;
  const activeVehicleCount = (vehiclesData?.items ?? []).filter(
    (v) => v.status === 'ACTIVE'
  ).length;

  const handleOpenDriverDialog = () => {
    setDriverMode('onboard');
    setFirstName('');
    setLastName('');
    setEmail('');
    setPhone('');
    setPassword('');
    setSelectedHubId(hubsData?.items[0]?.id ?? '');
    setSelectedVehicleId('');
    setSelectedUserId(availablePartnerMembers[0]?.userId ?? '');
    setMaxConcurrent('2');
    setIsVerified(true);
    setDriverDialogOpen(true);
  };

  const handleDriverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveHubId) return;
    try {
      if (driverMode === 'onboard') {
        const result = await onboardDriver({
          firstName,
          lastName,
          email,
          phone,
          ...(password.trim() ? { password: password.trim() } : {}),
          hubId: effectiveHubId,
          vehicleId: selectedVehicleId || null,
          isVerified,
          maxConcurrentDeliveries: Number(maxConcurrent) || 2,
        }).unwrap();
        if (result.passwordSetupUrl) {
          setCopiedSetupUrl(false);
          setSetupLinkModal({
            email: result.driver.user?.email ?? email,
            url: result.passwordSetupUrl,
            ...(result.emailError ? { emailError: result.emailError } : {}),
          });
        }
        dispatch(
          pushToast({
            title: result.passwordSetupSent
              ? 'Driver onboarded — password setup email sent'
              : result.welcomeEmailSent
                ? 'Driver onboarded — welcome email sent'
                : result.emailError
                  ? 'Driver onboarded, but email delivery failed'
                  : result.passwordSetupUrl
                    ? 'Driver onboarded — copy the one-time setup link'
                    : 'Driver onboarded successfully',
            variant: result.emailError ? 'warning' : 'success',
          })
        );
      } else {
        if (!selectedUserId) return;
        await createDriver({
          userId: selectedUserId,
          hubId: effectiveHubId,
          vehicleId: selectedVehicleId || null,
          isVerified,
          maxConcurrentDeliveries: Number(maxConcurrent) || 2,
        }).unwrap();
        dispatch(pushToast({ title: 'Driver profile linked', variant: 'success' }));
      }
      setDriverDialogOpen(false);
    } catch {
      // Displayed inline
    }
  };

  const handleToggleVerify = async (driver: DriverDto) => {
    try {
      await updateDriver({
        id: driver.id,
        body: { isVerified: !driver.isVerified },
      }).unwrap();
      dispatch(
        pushToast({
          title: !driver.isVerified ? 'Driver verified' : 'Driver unverified',
          variant: 'success',
        })
      );
    } catch (err) {
      dispatch(pushToast({ title: normalizeApiError(err).message, variant: 'danger' }));
    }
  };

  const openEditDriver = (driver: DriverDto) => {
    setEditingDriver(driver);
    setEditHubId(driver.hubId);
    setEditVehicleId(driver.vehicleId ?? '');
    setEditMaxConcurrent(String(driver.maxConcurrentDeliveries));
    setEditVerified(driver.isVerified);
  };

  const handleEditDriverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDriver || !editHubId) return;
    try {
      await updateDriver({
        id: editingDriver.id,
        body: {
          hubId: editHubId,
          vehicleId: editVehicleId || null,
          maxConcurrentDeliveries: Number(editMaxConcurrent) || 2,
          isVerified: editVerified,
        },
      }).unwrap();
      dispatch(pushToast({ title: 'Driver updated successfully', variant: 'success' }));
      setEditingDriver(null);
    } catch {
      // Displayed inline
    }
  };

  const handleConfirmDeleteDriver = async () => {
    if (!deleteTarget) return;
    try {
      await deleteDriver(deleteTarget.id).unwrap();
      dispatch(
        pushToast({
          title: `Removed ${deleteTarget.user?.name ?? 'driver'}`,
          variant: 'success',
        })
      );
      setDeleteTarget(null);
    } catch {
      // Displayed inline
    }
  };

  const handleCopySetupUrl = async () => {
    if (!setupLinkModal) return;
    try {
      await navigator.clipboard.writeText(setupLinkModal.url);
      setCopiedSetupUrl(true);
      dispatch(pushToast({ title: 'Setup link copied', variant: 'success' }));
    } catch {
      dispatch(pushToast({ title: 'Select the link and copy manually', variant: 'warning' }));
    }
  };

  const handleConfirmMembershipStatus = async () => {
    if (!statusTarget) return;
    try {
      await updateDriverStatus({
        id: statusTarget.driver.id,
        body: {
          status: statusTarget.nextStatus as 'ACTIVE' | 'SUSPENDED' | 'REVOKED',
          ...(statusReason.trim().length >= 3 ? { reason: statusReason.trim() } : {}),
        },
      }).unwrap();
      dispatch(
        pushToast({
          title: `Driver access set to ${statusTarget.nextStatus}`,
          variant: 'success',
        })
      );
      setStatusTarget(null);
      setStatusReason('');
    } catch {
      // Shown inline
    }
  };

  const openCreateVehicle = () => {
    setEditingVehicle(null);
    setPlateNumber('');
    setVehicleType(VEHICLE_TYPES.BIKE);
    setMaxWeightKg('25');
    setMaxVolumeLiters('60');
    setVehicleStatus(VEHICLE_STATUSES.ACTIVE);
    setVehicleDialogOpen(true);
  };

  const openEditVehicle = (vehicle: VehicleDto) => {
    setEditingVehicle(vehicle);
    setPlateNumber(vehicle.plateNumber);
    setVehicleType(vehicle.type);
    setMaxWeightKg(String(vehicle.maxWeightKg));
    setMaxVolumeLiters(String(vehicle.maxVolumeLiters));
    setVehicleStatus(vehicle.status);
    setVehicleDialogOpen(true);
  };

  const handleVehicleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      plateNumber: plateNumber.trim().toUpperCase(),
      type: vehicleType,
      maxWeightKg: Number(maxWeightKg),
      maxVolumeLiters: Number(maxVolumeLiters),
      status: vehicleStatus,
    };
    try {
      if (editingVehicle) {
        await updateVehicle({ id: editingVehicle.id, body: payload }).unwrap();
        dispatch(pushToast({ title: 'Vehicle updated', variant: 'success' }));
      } else {
        await createVehicle(payload).unwrap();
        dispatch(pushToast({ title: 'Vehicle registered', variant: 'success' }));
      }
      setVehicleDialogOpen(false);
    } catch {
      // Shown inline
    }
  };

  const activeDriverError = driverMode === 'onboard' ? onboardError : linkError;
  const activeVehicleError = editingVehicle ? updateVehicleError : createVehicleError;

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<Bike className="h-5 w-5" aria-hidden="true" />}
        title="Fleet & Drivers"
        description="Onboard delivery partners, verify credentials, suspend/reactivate access, and track vehicles."
        actions={
          canManage ? (
            activeTab === 'drivers' ? (
              <Button onClick={handleOpenDriverDialog}>
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                <span>Add Driver</span>
              </Button>
            ) : (
              <Button onClick={openCreateVehicle}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Add Vehicle</span>
              </Button>
            )
          ) : null
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Available Now"
          value={availableCount}
          hint={`${driversData?.total ?? 0} total driver(s)`}
          icon={<Activity className="h-5 w-5" />}
          tone="emerald"
        />
        <StatCard
          label="Verified Riders"
          value={verifiedCount}
          hint="Cleared for live dispatch"
          icon={<ShieldCheck className="h-5 w-5" />}
          tone="indigo"
        />
        <StatCard
          label="Active Vehicles"
          value={activeVehicleCount}
          hint={`${vehiclesData?.total ?? 0} registered total`}
          icon={<Truck className="h-5 w-5" />}
          tone="amber"
        />
      </div>

      <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-1">
        <button
          type="button"
          onClick={() => setActiveTab('drivers')}
          className={`inline-flex cursor-pointer items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all ${
            activeTab === 'drivers'
              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Bike className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Drivers ({driversData?.total ?? 0})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('vehicles')}
          className={`inline-flex cursor-pointer items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all ${
            activeTab === 'vehicles'
              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Truck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Vehicles ({vehiclesData?.total ?? 0})</span>
        </button>
      </div>

      {activeTab === 'drivers' ? (
        <Card>
          <CardHeader>
            <CardTitle as="h2">Delivery Partners</CardTitle>
            <CardDescription>
              Availability, hub assignment, vehicle link, and membership access controls.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loadingDrivers ? (
              <div className="space-y-2.5">
                <Skeleton className="h-12 w-full rounded-xl" />
                <Skeleton className="h-12 w-full rounded-xl" />
              </div>
            ) : driversError ? (
              <Alert variant="danger">{normalizeApiError(driversError).message}</Alert>
            ) : !driversData || driversData.items.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--text-secondary)]">
                No drivers onboarded yet.
              </p>
            ) : (
              <div
                className="responsive-table-wrap"
                role="region"
                tabIndex={0}
                aria-label="Delivery partners table"
              >
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>Driver</th>
                      <th>Hub / Vehicle</th>
                      <th>Availability</th>
                      <th>Access</th>
                      <th>Capacity</th>
                      {canManage ? <th className="text-right">Actions</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {driversData.items.map((driver) => {
                      const accessStatus = driver.membershipStatus ?? 'ACTIVE';
                      return (
                        <tr key={driver.id}>
                          <td>
                            <div>
                              <p className="font-semibold text-[var(--text-primary)]">
                                {driver.user?.name ?? driver.userId}
                              </p>
                              <p className="text-xs text-[var(--text-muted)]">
                                {driver.user?.email}
                                {driver.isVerified ? ' · Verified' : ' · Unverified'}
                              </p>
                            </div>
                          </td>
                          <td data-label="Hub / Vehicle">
                            <div>
                              <p className="font-medium">{driver.hubName ?? driver.hubId}</p>
                              <p className="font-mono text-xs text-[var(--text-muted)]">
                                {driver.vehiclePlate ?? 'No vehicle'}
                              </p>
                            </div>
                          </td>
                          <td data-label="Availability">
                            <Badge
                              variant={
                                driver.availabilityStatus === 'AVAILABLE'
                                  ? 'success'
                                  : driver.availabilityStatus === 'ON_BREAK'
                                    ? 'warning'
                                    : 'neutral'
                              }
                            >
                              {driver.availabilityStatus}
                            </Badge>
                          </td>
                          <td data-label="Access">
                            <Badge
                              variant={
                                accessStatus === 'ACTIVE'
                                  ? 'success'
                                  : accessStatus === 'SUSPENDED'
                                    ? 'warning'
                                    : 'danger'
                              }
                            >
                              {accessStatus}
                            </Badge>
                          </td>
                          <td
                            data-label="Capacity"
                            className="tabular-nums text-xs font-medium text-[var(--text-secondary)]"
                          >
                            {driver.activeDeliveryCount}/{driver.maxConcurrentDeliveries} active ·{' '}
                            {(driver.reliabilityScore * 100).toFixed(0)}% rel.
                          </td>
                          {canManage ? (
                            <td data-label="Actions" className="text-right">
                              <div className="flex flex-wrap justify-end gap-1.5">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => openEditDriver(driver)}
                                  aria-label={`Edit ${driver.user?.name ?? 'driver'}`}
                                >
                                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Edit</span>
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={isUpdatingDriver}
                                  onClick={() => void handleToggleVerify(driver)}
                                >
                                  {driver.isVerified ? (
                                    <>
                                      <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>Unverify</span>
                                    </>
                                  ) : (
                                    <>
                                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>Verify</span>
                                    </>
                                  )}
                                </Button>
                                {accessStatus === 'ACTIVE' ? (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() =>
                                      setStatusTarget({
                                        driver,
                                        nextStatus: MEMBERSHIP_STATUSES.SUSPENDED,
                                      })
                                    }
                                  >
                                    Suspend
                                  </Button>
                                ) : accessStatus === 'SUSPENDED' ? (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() =>
                                      setStatusTarget({
                                        driver,
                                        nextStatus: MEMBERSHIP_STATUSES.ACTIVE,
                                      })
                                    }
                                  >
                                    Reactivate
                                  </Button>
                                ) : null}
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setDeleteTarget(driver)}
                                  aria-label={`Delete ${driver.user?.name ?? 'driver'}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5 text-[var(--status-danger)]" aria-hidden="true" />
                                </Button>
                              </div>
                            </td>
                          ) : null}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle as="h2">Vehicles</CardTitle>
            <CardDescription>
              Registered fleet vehicles used for auto-dispatch weight and volume matching.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loadingVehicles ? (
              <div className="space-y-2.5">
                <Skeleton className="h-12 w-full rounded-xl" />
                <Skeleton className="h-12 w-full rounded-xl" />
              </div>
            ) : vehiclesError ? (
              <Alert variant="danger">{normalizeApiError(vehiclesError).message}</Alert>
            ) : !vehiclesData || vehiclesData.items.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--text-secondary)]">
                No vehicles registered yet.
              </p>
            ) : (
              <div
                className="responsive-table-wrap"
                role="region"
                tabIndex={0}
                aria-label="Vehicles table"
              >
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>Plate</th>
                      <th>Type</th>
                      <th>Max Weight</th>
                      <th>Max Volume</th>
                      <th>Status</th>
                      {canManage ? <th className="text-right">Actions</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {vehiclesData.items.map((vehicle) => (
                      <tr key={vehicle.id}>
                        <td className="font-mono font-semibold text-[var(--text-primary)]">
                          {vehicle.plateNumber}
                        </td>
                        <td data-label="Type">{vehicle.type}</td>
                        <td data-label="Max Weight" className="tabular-nums">
                          {vehicle.maxWeightKg} kg
                        </td>
                        <td data-label="Max Volume" className="tabular-nums">
                          {vehicle.maxVolumeLiters} L
                        </td>
                        <td data-label="Status">
                          <Badge
                            variant={
                              vehicle.status === 'ACTIVE'
                                ? 'success'
                                : vehicle.status === 'MAINTENANCE'
                                  ? 'warning'
                                  : 'neutral'
                            }
                          >
                            {vehicle.status}
                          </Badge>
                        </td>
                        {canManage ? (
                          <td data-label="Actions" className="text-right">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openEditVehicle(vehicle)}
                            >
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
      )}

      {/* Add / Onboard Driver Dialog */}
      <Dialog
        open={driverDialogOpen}
        onClose={() => setDriverDialogOpen(false)}
        title="Add Delivery Partner"
        description="Create a brand-new driver account or link an existing DELIVERY_PARTNER member."
      >
        <div className="mb-4 inline-flex w-full rounded-xl bg-[var(--bg-muted)] p-1">
          <button
            type="button"
            onClick={() => setDriverMode('onboard')}
            className={`flex-1 cursor-pointer rounded-lg py-2 text-xs font-semibold transition-all ${
              driverMode === 'onboard'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            New Driver Account
          </button>
          <button
            type="button"
            onClick={() => setDriverMode('link')}
            className={`flex-1 cursor-pointer rounded-lg py-2 text-xs font-semibold transition-all ${
              driverMode === 'link'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            Link Existing Member
          </button>
        </div>

        <form className="space-y-4" onSubmit={handleDriverSubmit}>
          {activeDriverError ? (
            <Alert variant="danger">{normalizeApiError(activeDriverError).message}</Alert>
          ) : null}

          {!hubsData?.items.length ? (
            <Alert variant="warning">Create at least one Hub before adding drivers.</Alert>
          ) : null}

          {driverMode === 'onboard' ? (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="drv-first" required>
                    First name
                  </Label>
                  <Input
                    id="drv-first"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="drv-last">Last name</Label>
                  <Input
                    id="drv-last"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="drv-email" required>
                    Email
                  </Label>
                  <Input
                    id="drv-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="drv-phone" required>
                    Phone
                  </Label>
                  <Input
                    id="drv-phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 9876543210"
                    required
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="drv-pw">Initial password (optional)</Label>
                <Input
                  id="drv-pw"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Leave blank to send password setup email"
                />
              </div>
            </>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="drv-member" required>
                Existing DELIVERY_PARTNER member
              </Label>
              <select
                id="drv-member"
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                className="flex h-10 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
              >
                {availablePartnerMembers.length === 0 ? (
                  <option value="">No unlinked DELIVERY_PARTNER members</option>
                ) : (
                  availablePartnerMembers.map((m) => (
                    <option key={m.id} value={m.userId ?? ''}>
                      {m.user?.name ?? m.user?.email} ({m.user?.email})
                    </option>
                  ))
                )}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="drv-hub" required>
                Assigned hub
              </Label>
              <select
                id="drv-hub"
                value={effectiveHubId}
                onChange={(e) => setSelectedHubId(e.target.value)}
                className="flex h-10 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
              >
                {(hubsData?.items ?? []).map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} ({h.code})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="drv-vehicle">Vehicle (optional)</Label>
              <select
                id="drv-vehicle"
                value={selectedVehicleId}
                onChange={(e) => setSelectedVehicleId(e.target.value)}
                className="flex h-10 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
              >
                <option value="">Unassigned</option>
                {(vehiclesData?.items ?? [])
                  .filter((v) => v.status !== VEHICLE_STATUSES.RETIRED)
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.plateNumber} ({v.type})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="drv-cap">Max concurrent deliveries</Label>
              <Input
                id="drv-cap"
                type="number"
                min="1"
                max="10"
                value={maxConcurrent}
                onChange={(e) => setMaxConcurrent(e.target.value)}
              />
            </div>
            <label className="mt-6 flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={isVerified}
                onChange={(e) => setIsVerified(e.target.checked)}
                className="h-4 w-4 rounded"
              />
              <span>Mark as verified</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setDriverDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              isLoading={isOnboarding || isLinking}
              disabled={
                !effectiveHubId || (driverMode === 'link' && !selectedUserId)
              }
            >
              {driverMode === 'onboard' ? 'Onboard Driver' : 'Link Driver'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Suspend / Reactivate Driver Confirmation */}
      <Dialog
        open={Boolean(statusTarget)}
        onClose={() => {
          setStatusTarget(null);
          setStatusReason('');
        }}
        title={
          statusTarget?.nextStatus === 'ACTIVE'
            ? 'Reactivate Driver Access'
            : 'Suspend Driver Access'
        }
        description={statusTarget?.driver.user?.email ?? ''}
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => {
                setStatusTarget(null);
                setStatusReason('');
              }}
            >
              Cancel
            </Button>
            <Button
              variant={statusTarget?.nextStatus === 'ACTIVE' ? 'primary' : 'danger'}
              isLoading={isUpdatingStatus}
              onClick={handleConfirmMembershipStatus}
            >
              Confirm {statusTarget?.nextStatus}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {statusError ? (
            <Alert variant="danger">{normalizeApiError(statusError).message}</Alert>
          ) : null}
          <p className="text-sm text-[var(--text-secondary)]">
            {statusTarget?.nextStatus === 'ACTIVE'
              ? 'This restores the driver’s access to your organization portal.'
              : 'Suspending immediately forces the driver OFFLINE and blocks API access to your organization until reactivated.'}
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="status-reason">Reason (optional)</Label>
            <Input
              id="status-reason"
              value={statusReason}
              onChange={(e) => setStatusReason(e.target.value)}
              placeholder="e.g., Pending license renewal"
            />
          </div>
        </div>
      </Dialog>

      {/* Edit Driver Dialog */}
      <Dialog
        open={Boolean(editingDriver)}
        onClose={() => setEditingDriver(null)}
        title="Edit Driver"
        description={editingDriver?.user?.email ?? ''}
      >
        <form className="space-y-4" onSubmit={handleEditDriverSubmit}>
          {updateDriverError ? (
            <Alert variant="danger">{normalizeApiError(updateDriverError).message}</Alert>
          ) : null}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="edit-drv-hub" required>
                Assigned hub
              </Label>
              <select
                id="edit-drv-hub"
                value={editHubId}
                onChange={(e) => setEditHubId(e.target.value)}
                className="flex h-10 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
              >
                {(hubsData?.items ?? []).map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} ({h.code})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-drv-vehicle">Vehicle (optional)</Label>
              <select
                id="edit-drv-vehicle"
                value={editVehicleId}
                onChange={(e) => setEditVehicleId(e.target.value)}
                className="flex h-10 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
              >
                <option value="">Unassigned</option>
                {(vehiclesData?.items ?? [])
                  .filter((v) => v.status !== VEHICLE_STATUSES.RETIRED)
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.plateNumber} ({v.type})
                    </option>
                  ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="edit-drv-cap">Max concurrent deliveries</Label>
              <Input
                id="edit-drv-cap"
                type="number"
                min="1"
                max="10"
                value={editMaxConcurrent}
                onChange={(e) => setEditMaxConcurrent(e.target.value)}
              />
            </div>
            <label className="mt-6 flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={editVerified}
                onChange={(e) => setEditVerified(e.target.checked)}
                className="h-4 w-4 rounded"
              />
              <span>Verified for live dispatch</span>
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setEditingDriver(null)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={isUpdatingDriver}>
              Save Changes
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Delete Driver Confirmation */}
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Remove Driver Profile"
        description={deleteTarget?.user?.email ?? ''}
        footer={
          <>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              isLoading={isDeletingDriver}
              onClick={() => void handleConfirmDeleteDriver()}
            >
              Delete Driver
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {deleteDriverError ? (
            <Alert variant="danger">{normalizeApiError(deleteDriverError).message}</Alert>
          ) : null}
          <p className="text-sm text-[var(--text-secondary)]">
            Removing <strong>{deleteTarget?.user?.name ?? 'this driver'}</strong> permanently
            deletes their driver profile from your fleet and revokes their organization access.
            Drivers with active deliveries or pending offers cannot be deleted until reassigned.
          </p>
        </div>
      </Dialog>

      {/* One-time Password Setup Link Modal (when SMTP is disabled or fails) */}
      <Dialog
        open={Boolean(setupLinkModal)}
        onClose={() => setSetupLinkModal(null)}
        title="Share Driver Setup Link"
        description={setupLinkModal?.email ?? ''}
        footer={
          <Button onClick={() => setSetupLinkModal(null)}>Done</Button>
        }
      >
        <div className="space-y-3">
          <Alert variant={setupLinkModal?.emailError ? 'danger' : 'warning'}>
            {setupLinkModal?.emailError
              ? `SMTP delivery failed (${setupLinkModal.emailError}). Share this one-time link directly with the driver.`
              : 'SMTP email is not configured on the server yet (EMAIL_DRIVER=console). Share this one-time password setup link with the driver, or configure SMTP in Render to send real emails automatically.'}
          </Alert>
          <div className="flex items-center gap-2">
            <Input
              readOnly
              value={setupLinkModal?.url ?? ''}
              aria-label="Driver password setup link"
              className="font-mono text-xs"
            />
            <Button
              variant="outline"
              onClick={() => void handleCopySetupUrl()}
              aria-label="Copy setup link"
            >
              {copiedSetupUrl ? (
                <Check className="h-4 w-4 text-[var(--status-success)]" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Vehicle Dialog */}
      <Dialog
        open={vehicleDialogOpen}
        onClose={() => setVehicleDialogOpen(false)}
        title={editingVehicle ? 'Edit Vehicle' : 'Register Vehicle'}
      >
        <form className="space-y-4" onSubmit={handleVehicleSubmit}>
          {activeVehicleError ? (
            <Alert variant="danger">{normalizeApiError(activeVehicleError).message}</Alert>
          ) : null}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="veh-plate" required>
                Plate number
              </Label>
              <Input
                id="veh-plate"
                className="font-mono"
                value={plateNumber}
                onChange={(e) => setPlateNumber(e.target.value.toUpperCase())}
                placeholder="KA-01-AB-1234"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="veh-type" required>
                Type
              </Label>
              <select
                id="veh-type"
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value as VehicleType)}
                className="flex h-10 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
              >
                {Object.values(VEHICLE_TYPES).map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="veh-weight" required>
                Max weight (kg)
              </Label>
              <Input
                id="veh-weight"
                type="number"
                step="0.5"
                min="1"
                value={maxWeightKg}
                onChange={(e) => setMaxWeightKg(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="veh-vol" required>
                Max volume (L)
              </Label>
              <Input
                id="veh-vol"
                type="number"
                step="1"
                min="1"
                value={maxVolumeLiters}
                onChange={(e) => setMaxVolumeLiters(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="veh-status" required>
                Status
              </Label>
              <select
                id="veh-status"
                value={vehicleStatus}
                onChange={(e) => setVehicleStatus(e.target.value as VehicleStatus)}
                className="flex h-10 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
              >
                {Object.values(VEHICLE_STATUSES).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setVehicleDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={isCreatingVehicle || isUpdatingVehicle}>
              {editingVehicle ? 'Save Changes' : 'Register Vehicle'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
