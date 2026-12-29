import {
  ALL_DELIVERY_STATUSES,
  DELIVERY_STATUSES,
  PACKAGE_PRIORITIES,
  PAYMENT_METHODS,
  PERMISSIONS,
  hasPermissionInList,
  type DeliveryDto,
  type DeliveryStatus,
  type PackagePriority,
  type PaymentMethod,
} from '@dispatchos/shared';
import {
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  MapPin,
  Package,
  PackagePlus,
  Search,
  Sparkles,
  Truck,
  Upload,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Alert } from '@/shared/components/feedback/Alert';
import { Skeleton } from '@/shared/components/feedback/Skeleton';
import { PageHeader } from '@/shared/components/layout/PageHeader';
import { LeafletMap } from '@/shared/components/maps/LeafletMap';
import { Badge, type BadgeVariant } from '@/shared/components/ui/Badge';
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
  useBulkImportCsvMutation,
  useCancelDeliveryMutation,
  useCreateDeliveryMutation,
  useGetDeliveriesQuery,
  useGetQuoteMutation,
  useLazySearchAddressQuery,
  useUpdateDeliveryStatusMutation,
  type BulkCsvResultDto,
  type ComputedQuoteDto,
  type GeocodeResultDto,
} from '@/shared/api/deliveryApi';
import { PodInspectorSection } from './PodInspectorSection';
import { useGetHubsQuery } from '@/shared/api/fleetApi';

const CSV_TEMPLATE = [
  'externalReferenceId,pickupAddress,pickupContactName,pickupContactPhone,pickupLat,pickupLng,dropoffAddress,dropoffContactName,dropoffContactPhone,dropoffContactEmail,dropoffLat,dropoffLng,packageDescription,weightKg,priority,paymentMethod',
  'ORD-1001,"100 Feet Road, Indiranagar, Bengaluru",Aarav Mehta,+91 9876543210,12.9784,77.6408,"80 Feet Road, Koramangala, Bengaluru",Riya Sen,+91 9876543211,riya@example.com,12.9352,77.6245,"Medical kit",1.5,EXPRESS,PREPAID',
  'ORD-1002,"MG Road, Bengaluru",Karan Rao,+91 9876543220,12.9756,77.6066,"HSR Layout Sector 2, Bengaluru",Maya Nair,+91 9876543221,,12.9121,77.6446,"Document parcel",0.5,STANDARD,COD',
].join('\n');

function statusBadgeVariant(status: DeliveryStatus): BadgeVariant {
  switch (status) {
    case 'DELIVERED':
      return 'success';
    case 'QUEUED':
    case 'CREATED':
      return 'info';
    case 'FAILED':
    case 'CANCELLED':
      return 'danger';
    case 'ASSIGNED':
    case 'PICKUP_EN_ROUTE':
    case 'PICKED_UP':
    case 'IN_TRANSIT':
    case 'ARRIVED':
      return 'warning';
    default:
      return 'neutral';
  }
}

function formatMoney(minor: number, currency = 'INR'): string {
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

const NEXT_OPS_STATUS: Partial<Record<DeliveryStatus, DeliveryStatus>> = {
  ASSIGNED: DELIVERY_STATUSES.PICKUP_EN_ROUTE,
  PICKUP_EN_ROUTE: DELIVERY_STATUSES.PICKED_UP,
  PICKED_UP: DELIVERY_STATUSES.IN_TRANSIT,
  IN_TRANSIT: DELIVERY_STATUSES.ARRIVED,
};

export function DeliveriesPage() {
  const dispatch = useAppDispatch();
  const session = useAppSelector((state) => state.auth.session);
  const canCreate = session
    ? hasPermissionInList(session.permissions, PERMISSIONS.DELIVERIES_CREATE)
    : false;
  const canUpdateStatus = session
    ? hasPermissionInList(session.permissions, PERMISSIONS.DELIVERIES_STATUS_UPDATE)
    : false;
  const canCancel = session
    ? hasPermissionInList(session.permissions, PERMISSIONS.DELIVERIES_CANCEL)
    : false;
  const orgSlug = session?.activeOrganization?.slug;

  const [statusFilter, setStatusFilter] = useState<DeliveryStatus | ''>('');
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [selectedDelivery, setSelectedDelivery] = useState<DeliveryDto | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [showCancelForm, setShowCancelForm] = useState(false);

  // Create form state
  const [pinTarget, setPinTarget] = useState<'pickup' | 'dropoff'>('pickup');
  const [hubId, setHubId] = useState('');
  const [externalRef, setExternalRef] = useState('');
  const [pickupAddress, setPickupAddress] = useState('');
  const [pickupName, setPickupName] = useState('');
  const [pickupPhone, setPickupPhone] = useState('');
  const [pickupCoords, setPickupCoords] = useState<[number, number]>([12.9784, 77.6408]); // [lat, lng]
  const [dropoffAddress, setDropoffAddress] = useState('');
  const [dropoffName, setDropoffName] = useState('');
  const [dropoffPhone, setDropoffPhone] = useState('');
  const [dropoffCoords, setDropoffCoords] = useState<[number, number]>([12.9352, 77.6245]); // [lat, lng]
  const [pkgDesc, setPkgDesc] = useState('');
  const [pkgWeight, setPkgWeight] = useState('1.5');
  const [priority, setPriority] = useState<PackagePriority>(PACKAGE_PRIORITIES.STANDARD);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(PAYMENT_METHODS.PREPAID);
  const [quote, setQuote] = useState<ComputedQuoteDto | null>(null);
  const [addrQuery, setAddrQuery] = useState('');
  const [addrResults, setAddrResults] = useState<GeocodeResultDto[]>([]);

  // CSV form state
  const [csvText, setCsvText] = useState('');
  const [csvMode, setCsvMode] = useState<'partial' | 'atomic'>('partial');
  const [csvResult, setCsvResult] = useState<BulkCsvResultDto | null>(null);

  const { data: hubsData } = useGetHubsQuery({ page: 1, limit: 100 });
  const { data, isLoading, error } = useGetDeliveriesQuery({
    page: 1,
    limit: 50,
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(search.trim() ? { search: search.trim() } : {}),
  });

  const [createDelivery, { isLoading: isCreating, error: createError }] =
    useCreateDeliveryMutation();
  const [fetchQuote, { isLoading: isQuoting }] = useGetQuoteMutation();
  const [bulkImportCsv, { isLoading: isImporting, error: importError }] =
    useBulkImportCsvMutation();
  const [updateStatus, { isLoading: isUpdatingStatus, error: statusError }] =
    useUpdateDeliveryStatusMutation();
  const [cancelDelivery, { isLoading: isCancelling, error: cancelError }] =
    useCancelDeliveryMutation();
  const [triggerGeocode, { isFetching: isSearchingAddr }] = useLazySearchAddressQuery();

  const items = data?.items ?? [];
  const queuedCount = items.filter((d) => d.deliveryStatus === 'QUEUED').length;
  const transitCount = items.filter((d) =>
    ['ASSIGNED', 'PICKUP_EN_ROUTE', 'PICKED_UP', 'IN_TRANSIT', 'ARRIVED'].includes(
      d.deliveryStatus
    )
  ).length;
  const deliveredCount = items.filter((d) => d.deliveryStatus === 'DELIVERED').length;

  const hubNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const h of hubsData?.items ?? []) {
      map.set(h.id, h.name);
    }
    return map;
  }, [hubsData]);

  const handleCalculateQuote = async () => {
    try {
      const res = await fetchQuote({
        ...(orgSlug ? { organizationSlug: orgSlug } : {}),
        pickupLocation: { type: 'Point', coordinates: [pickupCoords[1], pickupCoords[0]] },
        dropoffLocation: { type: 'Point', coordinates: [dropoffCoords[1], dropoffCoords[0]] },
        weightKg: Number(pkgWeight) || 1,
        priority,
      }).unwrap();
      setQuote(res);
    } catch (err) {
      dispatch(pushToast({ title: normalizeApiError(err).message, variant: 'danger' }));
    }
  };

  const handleAddressSearch = async () => {
    if (addrQuery.trim().length < 3) return;
    try {
      const res = await triggerGeocode(addrQuery.trim()).unwrap();
      setAddrResults(res);
    } catch {
      setAddrResults([]);
    }
  };

  const applyGeocodeResult = (result: GeocodeResultDto) => {
    if (pinTarget === 'pickup') {
      setPickupAddress(result.label.slice(0, 280));
      setPickupCoords([result.lat, result.lng]);
    } else {
      setDropoffAddress(result.label.slice(0, 280));
      setDropoffCoords([result.lat, result.lng]);
    }
    setAddrResults([]);
    setAddrQuery('');
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createDelivery({
        ...(hubId ? { hubId } : {}),
        ...(externalRef.trim() ? { externalReferenceId: externalRef.trim() } : {}),
        pickup: {
          address: pickupAddress.trim(),
          contactName: pickupName.trim(),
          contactPhone: pickupPhone.trim(),
          location: { type: 'Point', coordinates: [pickupCoords[1], pickupCoords[0]] },
        },
        dropoff: {
          address: dropoffAddress.trim(),
          contactName: dropoffName.trim(),
          contactPhone: dropoffPhone.trim(),
          location: { type: 'Point', coordinates: [dropoffCoords[1], dropoffCoords[0]] },
        },
        package: {
          description: pkgDesc.trim(),
          weightKg: Number(pkgWeight) || 1,
          priority,
        },
        paymentMethod,
      }).unwrap();
      dispatch(pushToast({ title: 'Delivery created and queued', variant: 'success' }));
      setCreateOpen(false);
      setQuote(null);
      setExternalRef('');
      setPkgDesc('');
    } catch {
      // Displayed via createError
    }
  };

  const handleDownloadTemplate = () => {
    const blob = new Blob([CSV_TEMPLATE], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'dispatchos-deliveries-template.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const handleCsvSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvText.trim()) return;
    try {
      const res = await bulkImportCsv({
        csvText,
        ...(hubId ? { hubId } : {}),
        mode: csvMode,
      }).unwrap();
      setCsvResult(res);
      dispatch(
        pushToast({
          title: `CSV import: ${res.createdCount} created, ${res.failedCount} failed`,
          variant: res.failedCount === 0 ? 'success' : 'warning',
        })
      );
    } catch {
      // Displayed via importError
    }
  };

  const handleAdvanceStatus = async (delivery: DeliveryDto, toStatus: DeliveryStatus) => {
    try {
      const updated = await updateStatus({
        id: delivery.id,
        body: {
          toStatus: toStatus as
            | 'QUEUED'
            | 'PICKUP_EN_ROUTE'
            | 'PICKED_UP'
            | 'IN_TRANSIT'
            | 'ARRIVED',
        },
      }).unwrap();
      setSelectedDelivery(updated);
      dispatch(pushToast({ title: `Status updated to ${toStatus}`, variant: 'success' }));
    } catch {
      // Displayed via statusError
    }
  };

  const handleCancelSubmit = async () => {
    if (!selectedDelivery || cancelReason.trim().length < 3) return;
    try {
      const updated = await cancelDelivery({
        id: selectedDelivery.id,
        body: { reason: cancelReason.trim() },
      }).unwrap();
      setSelectedDelivery(updated);
      setShowCancelForm(false);
      setCancelReason('');
      dispatch(pushToast({ title: 'Delivery cancelled', variant: 'info' }));
    } catch {
      // Displayed via cancelError
    }
  };

  const copyTrackingLink = (token: string) => {
    const url = `${window.location.origin}/track/${token}`;
    void navigator.clipboard?.writeText(url);
    dispatch(pushToast({ title: 'Tracking link copied', variant: 'success' }));
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<Package className="h-5 w-5" aria-hidden="true" />}
        title="Deliveries"
        description="Create jobs, import CSV batches, inspect status timelines, and share live tracking links."
        actions={
          canCreate ? (
            <>
              <Button
                variant="outline"
                onClick={() => {
                  setCsvResult(null);
                  setCsvOpen(true);
                }}
              >
                <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                <span>Import CSV</span>
              </Button>
              <Button
                onClick={() => {
                  setQuote(null);
                  setCreateOpen(true);
                }}
              >
                <PackagePlus className="h-4 w-4" aria-hidden="true" />
                <span>New Delivery</span>
              </Button>
            </>
          ) : null
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Orders"
          value={data?.total ?? 0}
          hint="Scoped to active org"
          icon={<Package className="h-5 w-5" />}
          tone="indigo"
        />
        <StatCard
          label="Queued"
          value={queuedCount}
          hint="Awaiting dispatch"
          icon={<Clock className="h-5 w-5" />}
          tone="amber"
        />
        <StatCard
          label="In Progress"
          value={transitCount}
          hint="Assigned or en route"
          icon={<Truck className="h-5 w-5" />}
          tone="rose"
        />
        <StatCard
          label="Delivered"
          value={deliveredCount}
          hint="Completed on current page"
          icon={<CheckCircle2 className="h-5 w-5" />}
          tone="emerald"
        />
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle as="h2">Delivery Queue</CardTitle>
            <CardDescription>
              {data ? `${data.total} delivery record(s)` : 'Loading orders'}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Ref, recipient, address..."
                className="pl-10"
                aria-label="Search deliveries"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as DeliveryStatus | '')}
              aria-label="Filter delivery status"
              className="h-10 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
            >
              <option value="">All statuses</option>
              {ALL_DELIVERY_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2.5">
              <Skeleton className="h-14 w-full rounded-xl" />
              <Skeleton className="h-14 w-full rounded-xl" />
            </div>
          ) : error ? (
            <Alert variant="danger">{normalizeApiError(error).message}</Alert>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-[var(--border-strong)] py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                <Package className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold">No deliveries yet</p>
                <p className="text-xs text-[var(--text-muted)]">
                  Create a point-to-point delivery, upload a CSV batch, or ingest via API key.
                </p>
              </div>
              {canCreate ? (
                <Button size="sm" onClick={() => setCreateOpen(true)}>
                  <PackagePlus className="h-4 w-4" aria-hidden="true" />
                  <span>Create First Delivery</span>
                </Button>
              ) : null}
            </div>
          ) : (
            <div
              className="responsive-table-wrap"
              role="region"
              tabIndex={0}
              aria-label="Deliveries table"
            >
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>Order / Route</th>
                    <th>Channel</th>
                    <th>Package</th>
                    <th>Fee / Pay</th>
                    <th>Status</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((delivery) => (
                    <tr key={delivery.id}>
                      <td>
                        <div className="min-w-0">
                          <p className="font-mono text-xs font-bold text-[var(--text-primary)]">
                            {delivery.externalReferenceId ??
                              `TRK-${delivery.trackingToken.slice(0, 8).toUpperCase()}`}
                          </p>
                          <p className="truncate text-xs text-[var(--text-secondary)]">
                            {delivery.dropoff.contactName} · {delivery.dropoff.address}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)]">
                            Hub: {hubNameMap.get(delivery.hubId) ?? 'Assigned hub'}
                          </p>
                        </div>
                      </td>
                      <td data-label="Channel">
                        <Badge variant="neutral">
                          {delivery.intakeChannel.replace(/_/g, ' ')}
                        </Badge>
                      </td>
                      <td data-label="Package" className="text-xs">
                        <p className="font-medium">{delivery.package.description}</p>
                        <p className="tabular-nums text-[var(--text-muted)]">
                          {delivery.package.weightKg} kg · {delivery.package.priority}
                        </p>
                      </td>
                      <td data-label="Fee / Pay" className="text-xs">
                        <p className="tabular-nums font-bold">
                          {formatMoney(delivery.pricing.totalMinor, delivery.pricing.currency)}
                        </p>
                        <p className="text-[var(--text-muted)]">
                          {delivery.paymentMethod} · {delivery.paymentStatus}
                        </p>
                      </td>
                      <td data-label="Status">
                        <Badge variant={statusBadgeVariant(delivery.deliveryStatus)}>
                          {delivery.deliveryStatus}
                        </Badge>
                      </td>
                      <td data-label="Actions" className="text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setSelectedDelivery(delivery);
                              setShowCancelForm(false);
                              setCancelReason('');
                            }}
                          >
                            Details
                          </Button>
                          <Link
                            to={`/track/${delivery.trackingToken}`}
                            className="inline-flex h-8.5 items-center rounded-xl border border-[var(--border-strong)] px-2.5 text-xs font-semibold hover:bg-[var(--bg-muted)]"
                            title="Open public live tracking page"
                          >
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Create Delivery Dialog */}
      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Point-to-Point Delivery"
        description="Pin pickup & drop-off coordinates on the map or search via Nominatim (₹0)."
        className="max-w-3xl"
      >
        <form className="space-y-4" onSubmit={handleCreateSubmit}>
          {createError ? (
            <Alert variant="danger">{normalizeApiError(createError).message}</Alert>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={pinTarget === 'pickup' ? 'primary' : 'outline'}
              onClick={() => setPinTarget('pickup')}
            >
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Set Pickup Pin</span>
            </Button>
            <Button
              size="sm"
              variant={pinTarget === 'dropoff' ? 'primary' : 'outline'}
              onClick={() => setPinTarget('dropoff')}
            >
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Set Drop-off Pin</span>
            </Button>
            <div className="flex flex-1 gap-1.5 min-w-[200px]">
              <Input
                value={addrQuery}
                onChange={(e) => setAddrQuery(e.target.value)}
                placeholder={`Search ${pinTarget} address...`}
                className="h-8.5 text-xs"
              />
              <Button
                size="sm"
                variant="outline"
                isLoading={isSearchingAddr}
                onClick={() => void handleAddressSearch()}
              >
                Find
              </Button>
            </div>
          </div>

          {addrResults.length > 0 ? (
            <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 p-2">
              {addrResults.map((r, i) => (
                <button
                  key={`${r.lat}-${r.lng}-${i}`}
                  type="button"
                  onClick={() => applyGeocodeResult(r)}
                  className="block w-full cursor-pointer rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-[var(--bg-surface)]"
                >
                  {r.label}
                </button>
              ))}
            </div>
          ) : null}

          <LeafletMap
            center={pinTarget === 'pickup' ? pickupCoords : dropoffCoords}
            zoom={12}
            interactiveCursor="crosshair"
            className="h-[220px]"
            markers={[
              {
                id: 'pickup',
                lat: pickupCoords[0],
                lng: pickupCoords[1],
                label: 'Pickup',
                color: '#4f46e5',
              },
              {
                id: 'dropoff',
                lat: dropoffCoords[0],
                lng: dropoffCoords[1],
                label: 'Drop-off',
                color: '#059669',
              },
            ]}
            onMapClick={(lat, lng) => {
              if (pinTarget === 'pickup') setPickupCoords([lat, lng]);
              else setDropoffCoords([lat, lng]);
            }}
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] p-3.5">
              <p className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
                Pickup Point
              </p>
              <Input
                value={pickupAddress}
                onChange={(e) => setPickupAddress(e.target.value)}
                placeholder="Pickup street address"
                required
              />
              <div className="grid grid-cols-2 gap-2">
                <Input
                  value={pickupName}
                  onChange={(e) => setPickupName(e.target.value)}
                  placeholder="Contact name"
                  required
                />
                <Input
                  value={pickupPhone}
                  onChange={(e) => setPickupPhone(e.target.value)}
                  placeholder="+91 98765..."
                  required
                />
              </div>
              <p className="font-mono text-[10px] text-[var(--text-muted)]">
                {pickupCoords[0].toFixed(4)}, {pickupCoords[1].toFixed(4)}
              </p>
            </div>

            <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] p-3.5">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                Drop-off Point
              </p>
              <Input
                value={dropoffAddress}
                onChange={(e) => setDropoffAddress(e.target.value)}
                placeholder="Drop-off street address"
                required
              />
              <div className="grid grid-cols-2 gap-2">
                <Input
                  value={dropoffName}
                  onChange={(e) => setDropoffName(e.target.value)}
                  placeholder="Recipient name"
                  required
                />
                <Input
                  value={dropoffPhone}
                  onChange={(e) => setDropoffPhone(e.target.value)}
                  placeholder="+91 98765..."
                  required
                />
              </div>
              <p className="font-mono text-[10px] text-[var(--text-muted)]">
                {dropoffCoords[0].toFixed(4)}, {dropoffCoords[1].toFixed(4)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="del-desc" required>
                Package description
              </Label>
              <Input
                id="del-desc"
                value={pkgDesc}
                onChange={(e) => setPkgDesc(e.target.value)}
                placeholder="Prescription medicines / documents"
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="del-weight" required>
                Weight (kg)
              </Label>
              <Input
                id="del-weight"
                type="number"
                step="0.1"
                min="0.1"
                value={pkgWeight}
                onChange={(e) => setPkgWeight(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="del-hub">Hub (auto if blank)</Label>
              <select
                id="del-hub"
                value={hubId}
                onChange={(e) => setHubId(e.target.value)}
                className="flex h-10 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
              >
                <option value="">Auto-resolve</option>
                {(hubsData?.items ?? []).map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="del-priority">Priority</Label>
              <select
                id="del-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as PackagePriority)}
                className="flex h-10 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
              >
                <option value="STANDARD">STANDARD</option>
                <option value="EXPRESS">EXPRESS (+35%)</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="del-pay">Payment</Label>
              <select
                id="del-pay"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="flex h-10 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
              >
                <option value="PREPAID">PREPAID</option>
                <option value="COD">COD</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="del-ref">External Ref</Label>
              <Input
                id="del-ref"
                value={externalRef}
                onChange={(e) => setExternalRef(e.target.value)}
                placeholder="ORD-9001"
                className="font-mono text-xs"
              />
            </div>
          </div>

          {quote ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] p-3.5 text-sm">
              <div>
                <p className="font-bold text-[var(--status-success)]">
                  Estimated Fee: {formatMoney(quote.totalMinor, quote.currency)}
                </p>
                <p className="tabular-nums text-xs text-[var(--text-secondary)]">
                  {quote.distanceKm} km · ~{quote.estimatedMinutes} min · SLA {quote.slaMinutes}m ·{' '}
                  {quote.zoneName ?? 'Fallback pricing'} ({quote.routeSource})
                </p>
              </div>
              <Badge variant="success">Quoted</Badge>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <Button
              variant="outline"
              isLoading={isQuoting}
              onClick={() => void handleCalculateQuote()}
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>Calculate Quote</span>
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" isLoading={isCreating}>
                Create Delivery
              </Button>
            </div>
          </div>
        </form>
      </Dialog>

      {/* Bulk CSV Import Dialog */}
      <Dialog
        open={csvOpen}
        onClose={() => setCsvOpen(false)}
        title="Bulk CSV Import"
        description="Upload or paste up to 200 delivery rows with Zod validation and partial/atomic reporting."
        className="max-w-2xl"
      >
        <form className="space-y-4" onSubmit={handleCsvSubmit}>
          {importError ? (
            <Alert variant="danger">{normalizeApiError(importError).message}</Alert>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-strong)] px-3 py-2 text-xs font-semibold hover:bg-[var(--bg-muted)]">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Choose CSV File</span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvFile}
                className="sr-only"
              />
            </label>
            <Button size="sm" variant="ghost" onClick={handleDownloadTemplate}>
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download Template</span>
            </Button>
          </div>

          <textarea
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            rows={7}
            placeholder="Paste CSV rows here or choose a .csv file above..."
            className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            required
          />

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="radio"
                checked={csvMode === 'partial'}
                onChange={() => setCsvMode('partial')}
              />
              <span>Partial (create valid rows, report invalid)</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="radio"
                checked={csvMode === 'atomic'}
                onChange={() => setCsvMode('atomic')}
              />
              <span>Atomic (reject batch if any row fails)</span>
            </label>
          </div>

          {csvResult ? (
            <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 p-3.5 text-xs">
              <p className="font-bold">
                Result: {csvResult.createdCount} created · {csvResult.failedCount} failed (
                {csvResult.totalRows} total)
              </p>
              {csvResult.errors.length > 0 ? (
                <ul className="max-h-32 space-y-1 overflow-y-auto text-[var(--status-danger)]">
                  {csvResult.errors.map((errItem, idx) => (
                    <li key={idx}>
                      Row {errItem.rowNumber}: {errItem.errors.join('; ')}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCsvOpen(false)}>
              Close
            </Button>
            <Button type="submit" isLoading={isImporting} disabled={!csvText.trim()}>
              Run CSV Import
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Delivery Detail Dialog */}
      <Dialog
        open={Boolean(selectedDelivery)}
        onClose={() => setSelectedDelivery(null)}
        title={
          selectedDelivery?.externalReferenceId ??
          `TRK-${selectedDelivery?.trackingToken.slice(0, 8).toUpperCase() ?? ''}`
        }
        description={selectedDelivery?.package.description}
        className="max-w-2xl"
      >
        {selectedDelivery ? (
          <div className="space-y-4">
            {statusError ? (
              <Alert variant="danger">{normalizeApiError(statusError).message}</Alert>
            ) : null}
            {cancelError ? (
              <Alert variant="danger">{normalizeApiError(cancelError).message}</Alert>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={statusBadgeVariant(selectedDelivery.deliveryStatus)}>
                  {selectedDelivery.deliveryStatus}
                </Badge>
                <Badge variant="neutral">
                  {selectedDelivery.paymentMethod} · {selectedDelivery.paymentStatus}
                </Badge>
                <Badge variant="info">{selectedDelivery.package.priority}</Badge>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => copyTrackingLink(selectedDelivery.trackingToken)}
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copy Tracking Link</span>
              </Button>
            </div>

            <LeafletMap
              center={[
                selectedDelivery.pickup.location.coordinates[1],
                selectedDelivery.pickup.location.coordinates[0],
              ]}
              zoom={12}
              className="h-[200px]"
              markers={[
                {
                  id: 'd-pick',
                  lat: selectedDelivery.pickup.location.coordinates[1],
                  lng: selectedDelivery.pickup.location.coordinates[0],
                  label: `Pickup: ${selectedDelivery.pickup.contactName}`,
                  color: '#4f46e5',
                },
                {
                  id: 'd-drop',
                  lat: selectedDelivery.dropoff.location.coordinates[1],
                  lng: selectedDelivery.dropoff.location.coordinates[0],
                  label: `Drop-off: ${selectedDelivery.dropoff.contactName}`,
                  color: '#059669',
                },
              ]}
            />

            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div className="rounded-xl bg-[var(--bg-muted)]/60 p-3">
                <p className="font-bold text-[var(--text-muted)]">Pickup</p>
                <p className="mt-1 font-semibold">{selectedDelivery.pickup.contactName}</p>
                <p>{selectedDelivery.pickup.address}</p>
                <p className="text-[var(--text-muted)]">{selectedDelivery.pickup.contactPhone}</p>
              </div>
              <div className="rounded-xl bg-[var(--bg-muted)]/60 p-3">
                <p className="font-bold text-[var(--text-muted)]">Drop-off</p>
                <p className="mt-1 font-semibold">{selectedDelivery.dropoff.contactName}</p>
                <p>{selectedDelivery.dropoff.address}</p>
                <p className="text-[var(--text-muted)]">{selectedDelivery.dropoff.contactPhone}</p>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Status Timeline
              </p>
              <ol className="space-y-2 border-l-2 border-[var(--border-subtle)] pl-4 text-xs">
                {selectedDelivery.statusHistory.map((h, i) => (
                  <li key={`${h.to}-${i}`} className="relative">
                    <span className="absolute top-1 -left-[21px] h-2.5 w-2.5 rounded-full bg-[var(--accent-primary)] ring-4 ring-[var(--bg-surface)]" />
                    <p className="font-semibold">{h.to}</p>
                    <p className="text-[var(--text-muted)]">
                      {new Date(h.timestamp).toLocaleString()} · {h.actorRole}
                      {h.reason ? ` — ${h.reason}` : ''}
                    </p>
                  </li>
                ))}
              </ol>
            </div>

            <PodInspectorSection
              delivery={selectedDelivery}
              onDeliveryUpdated={(updated) => setSelectedDelivery(updated)}
            />

            {showCancelForm ? (
              <div className="space-y-2 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-3">
                <Label htmlFor="cancel-reason" required>
                  Cancellation reason
                </Label>
                <Input
                  id="cancel-reason"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Customer requested cancellation"
                />
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="outline" onClick={() => setShowCancelForm(false)}>
                    Keep Order
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    isLoading={isCancelling}
                    disabled={cancelReason.trim().length < 3}
                    onClick={() => void handleCancelSubmit()}
                  >
                    Confirm Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
                {canUpdateStatus && NEXT_OPS_STATUS[selectedDelivery.deliveryStatus] ? (
                  <Button
                    size="sm"
                    isLoading={isUpdatingStatus}
                    onClick={() =>
                      void handleAdvanceStatus(
                        selectedDelivery,
                        NEXT_OPS_STATUS[selectedDelivery.deliveryStatus]!
                      )
                    }
                  >
                    Mark {NEXT_OPS_STATUS[selectedDelivery.deliveryStatus]}
                  </Button>
                ) : null}
                {canCancel &&
                ['CREATED', 'QUEUED', 'ASSIGNED'].includes(selectedDelivery.deliveryStatus) ? (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => setShowCancelForm(true)}
                  >
                    Cancel Delivery
                  </Button>
                ) : null}
              </div>
            )}
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
