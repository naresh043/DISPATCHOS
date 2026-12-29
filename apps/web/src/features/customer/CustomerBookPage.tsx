import {
  PACKAGE_PRIORITIES,
  PAYMENT_METHODS,
  type PackagePriority,
  type PaymentMethod,
} from '@dispatchos/shared';
import {
  ArrowRight,
  CheckCircle2,
  MapPin,
  Package,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Alert } from '@/shared/components/feedback/Alert';
import { PageHeader } from '@/shared/components/layout/PageHeader';
import { LeafletMap } from '@/shared/components/maps/LeafletMap';
import { Badge } from '@/shared/components/ui/Badge';
import { Button, buttonVariants } from '@/shared/components/ui/Button';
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
  useBookCustomerDeliveryMutation,
  useGetPublicOrgsQuery,
  useGetQuoteMutation,
  useLazySearchAddressQuery,
  type ComputedQuoteDto,
  type GeocodeResultDto,
} from '@/shared/api/deliveryApi';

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

export function CustomerBookPage() {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const session = useAppSelector((state) => state.auth.session);
  const { data: providers } = useGetPublicOrgsQuery();
  const [fetchQuote, { isLoading: isQuoting }] = useGetQuoteMutation();
  const [bookDelivery, { isLoading: isBooking, error: bookError }] =
    useBookCustomerDeliveryMutation();
  const [triggerGeocode, { isFetching: isSearching }] = useLazySearchAddressQuery();

  const [orgSlug, setOrgSlug] = useState('');
  const [pinTarget, setPinTarget] = useState<'pickup' | 'dropoff'>('pickup');
  const [pickupAddress, setPickupAddress] = useState('');
  const [pickupName, setPickupName] = useState(session?.user.name ?? '');
  const [pickupPhone, setPickupPhone] = useState(session?.user.phone ?? '');
  const [pickupCoords, setPickupCoords] = useState<[number, number]>([12.9784, 77.6408]);
  const [dropoffAddress, setDropoffAddress] = useState('');
  const [dropoffName, setDropoffName] = useState('');
  const [dropoffPhone, setDropoffPhone] = useState('');
  const [dropoffCoords, setDropoffCoords] = useState<[number, number]>([12.9352, 77.6245]);
  const [pkgDesc, setPkgDesc] = useState('');
  const [weightKg, setWeightKg] = useState('1.0');
  const [priority, setPriority] = useState<PackagePriority>(PACKAGE_PRIORITIES.STANDARD);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(PAYMENT_METHODS.PREPAID);
  const [quote, setQuote] = useState<ComputedQuoteDto | null>(null);
  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState<GeocodeResultDto[]>([]);

  useEffect(() => {
    if (!orgSlug && providers?.[0]?.slug) {
      setOrgSlug(providers[0].slug);
    }
  }, [providers, orgSlug]);

  const handleQuote = async () => {
    if (!orgSlug) return;
    try {
      const q = await fetchQuote({
        organizationSlug: orgSlug,
        pickupLocation: { type: 'Point', coordinates: [pickupCoords[1], pickupCoords[0]] },
        dropoffLocation: { type: 'Point', coordinates: [dropoffCoords[1], dropoffCoords[0]] },
        weightKg: Number(weightKg) || 1,
        priority,
      }).unwrap();
      setQuote(q);
    } catch (err) {
      dispatch(pushToast({ title: normalizeApiError(err).message, variant: 'danger' }));
    }
  };

  const handleSearch = async () => {
    if (searchQ.trim().length < 3) return;
    try {
      setSearchResults(await triggerGeocode(searchQ.trim()).unwrap());
    } catch {
      setSearchResults([]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgSlug) return;
    try {
      const order = await bookDelivery({
        organizationSlug: orgSlug,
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
          weightKg: Number(weightKg) || 1,
          priority,
        },
        paymentMethod,
      }).unwrap();
      dispatch(pushToast({ title: 'Delivery booked!', variant: 'success' }));
      navigate(`/track/${order.trackingToken}`);
    } catch {
      // Displayed inline
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<Package className="h-5 w-5" aria-hidden="true" />}
        title="Book a Delivery"
        description="Point-to-point pickup & drop-off with instant zone pricing and live tracking."
        actions={
          <Link to="/customer/orders" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            My Orders
          </Link>
        }
      />

      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 gap-6 lg:grid-cols-12"
      >
        <div className="space-y-5 lg:col-span-8">
          {bookError ? (
            <Alert variant="danger">{normalizeApiError(bookError).message}</Alert>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle as="h2">1. Select Delivery Partner &amp; Pins</CardTitle>
              <CardDescription>
                Choose a provider and tap the map to set Pickup &amp; Drop-off locations.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="cust-provider" required>
                  Delivery Provider
                </Label>
                <select
                  id="cust-provider"
                  value={orgSlug}
                  onChange={(e) => {
                    setOrgSlug(e.target.value);
                    setQuote(null);
                  }}
                  className="flex h-10 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
                  required
                >
                  {(providers ?? []).map((p) => (
                    <option key={p.id} value={p.slug}>
                      {p.name} ({p.organizationType})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant={pinTarget === 'pickup' ? 'primary' : 'outline'}
                  onClick={() => setPinTarget('pickup')}
                >
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Pickup Pin</span>
                </Button>
                <Button
                  size="sm"
                  variant={pinTarget === 'dropoff' ? 'primary' : 'outline'}
                  onClick={() => setPinTarget('dropoff')}
                >
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Drop-off Pin</span>
                </Button>
                <div className="flex flex-1 gap-1.5 min-w-[180px]">
                  <Input
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    placeholder={`Search ${pinTarget} landmark...`}
                    className="h-8.5 text-xs"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    isLoading={isSearching}
                    onClick={() => void handleSearch()}
                  >
                    Go
                  </Button>
                </div>
              </div>

              {searchResults.length > 0 ? (
                <div className="max-h-32 space-y-1 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 p-2">
                  {searchResults.map((r, i) => (
                    <button
                      key={`${r.lat}-${i}`}
                      type="button"
                      onClick={() => {
                        if (pinTarget === 'pickup') {
                          setPickupAddress(r.label.slice(0, 280));
                          setPickupCoords([r.lat, r.lng]);
                        } else {
                          setDropoffAddress(r.label.slice(0, 280));
                          setDropoffCoords([r.lat, r.lng]);
                        }
                        setSearchResults([]);
                        setSearchQ('');
                      }}
                      className="block w-full cursor-pointer rounded-lg px-2 py-1.5 text-left text-xs hover:bg-[var(--bg-surface)]"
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
                className="h-[260px] sm:h-[300px]"
                markers={[
                  {
                    id: 'c-pick',
                    lat: pickupCoords[0],
                    lng: pickupCoords[1],
                    label: 'Pickup',
                    color: '#4f46e5',
                  },
                  {
                    id: 'c-drop',
                    lat: dropoffCoords[0],
                    lng: dropoffCoords[1],
                    label: 'Drop-off',
                    color: '#059669',
                  },
                ]}
                onMapClick={(lat, lng) => {
                  if (pinTarget === 'pickup') setPickupCoords([lat, lng]);
                  else setDropoffCoords([lat, lng]);
                  setQuote(null);
                }}
              />

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] p-3.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
                    Pickup Details
                  </p>
                  <Input
                    value={pickupAddress}
                    onChange={(e) => setPickupAddress(e.target.value)}
                    placeholder="Full pickup address"
                    required
                  />
                  <Input
                    value={pickupName}
                    onChange={(e) => setPickupName(e.target.value)}
                    placeholder="Sender name"
                    required
                  />
                  <Input
                    value={pickupPhone}
                    onChange={(e) => setPickupPhone(e.target.value)}
                    placeholder="+91 9876543210"
                    required
                  />
                </div>
                <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] p-3.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                    Drop-off Details
                  </p>
                  <Input
                    value={dropoffAddress}
                    onChange={(e) => setDropoffAddress(e.target.value)}
                    placeholder="Full delivery address"
                    required
                  />
                  <Input
                    value={dropoffName}
                    onChange={(e) => setDropoffName(e.target.value)}
                    placeholder="Recipient name"
                    required
                  />
                  <Input
                    value={dropoffPhone}
                    onChange={(e) => setDropoffPhone(e.target.value)}
                    placeholder="+91 9876543211"
                    required
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle as="h2">2. Package &amp; Priority</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="cust-desc" required>
                    What are you sending?
                  </Label>
                  <Input
                    id="cust-desc"
                    value={pkgDesc}
                    onChange={(e) => setPkgDesc(e.target.value)}
                    placeholder="Documents, parcel box, medicines..."
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cust-weight" required>
                    Weight (kg)
                  </Label>
                  <Input
                    id="cust-weight"
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    setPriority(PACKAGE_PRIORITIES.STANDARD);
                    setQuote(null);
                  }}
                  className={`flex cursor-pointer items-center justify-between rounded-xl border p-3.5 text-left transition-all ${
                    priority === 'STANDARD'
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]'
                      : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div>
                    <p className="text-sm font-bold">Standard</p>
                    <p className="text-xs text-[var(--text-secondary)]">Best value SLA</p>
                  </div>
                  <CheckCircle2
                    className={`h-4.5 w-4.5 ${
                      priority === 'STANDARD'
                        ? 'text-[var(--accent-primary)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                    aria-hidden="true"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPriority(PACKAGE_PRIORITIES.EXPRESS);
                    setQuote(null);
                  }}
                  className={`flex cursor-pointer items-center justify-between rounded-xl border p-3.5 text-left transition-all ${
                    priority === 'EXPRESS'
                      ? 'border-amber-500 bg-amber-500/12'
                      : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div>
                    <p className="flex items-center gap-1 text-sm font-bold">
                      <Zap className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                      Express
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">25% faster SLA</p>
                  </div>
                  <Badge variant="warning">+35%</Badge>
                </button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Sticky Checkout Summary Card */}
        <div className="lg:col-span-4">
          <Card className="lg:sticky lg:top-24">
            <CardHeader>
              <CardTitle as="h2">Fare Summary</CardTitle>
              <CardDescription>
                Zone pricing powered by OSRM (+ Haversine fallback).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="cust-pay">Payment method</Label>
                <select
                  id="cust-pay"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="flex h-10 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
                >
                  <option value="PREPAID">Prepaid</option>
                  <option value="COD">Cash on Delivery (COD)</option>
                </select>
              </div>

              {quote ? (
                <dl className="space-y-2 rounded-xl bg-[var(--bg-muted)]/70 p-4 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-[var(--text-secondary)]">Distance</dt>
                    <dd className="tabular-nums font-medium">{quote.distanceKm} km</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[var(--text-secondary)]">Est. ETA</dt>
                    <dd className="tabular-nums font-medium">~{quote.estimatedMinutes} min</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[var(--text-secondary)]">Base fare</dt>
                    <dd className="tabular-nums">{formatMoney(quote.baseMinor, quote.currency)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[var(--text-secondary)]">Distance fare</dt>
                    <dd className="tabular-nums">
                      {formatMoney(quote.distanceMinor, quote.currency)}
                    </dd>
                  </div>
                  {quote.expressSurchargeMinor > 0 ? (
                    <div className="flex justify-between text-amber-700 dark:text-amber-300">
                      <dt>Express surcharge</dt>
                      <dd className="tabular-nums">
                        {formatMoney(quote.expressSurchargeMinor, quote.currency)}
                      </dd>
                    </div>
                  ) : null}
                  <div className="flex justify-between border-t border-[var(--border-subtle)] pt-2 text-base font-extrabold">
                    <dt>Total</dt>
                    <dd className="tabular-nums">
                      {formatMoney(quote.totalMinor, quote.currency)}
                    </dd>
                  </div>
                  <p className="pt-1 text-[11px] text-[var(--text-muted)]">
                    Zone: {quote.zoneName ?? 'Standard coverage'} · SLA {quote.slaMinutes}m
                  </p>
                </dl>
              ) : (
                <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-4 text-center text-xs text-[var(--text-muted)]">
                  Tap <strong>Get Instant Quote</strong> to preview distance, ETA, and exact fare.
                </div>
              )}

              <Button
                variant="outline"
                className="w-full"
                isLoading={isQuoting}
                disabled={!orgSlug}
                onClick={() => void handleQuote()}
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>Get Instant Quote</span>
              </Button>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                isLoading={isBooking}
                disabled={!orgSlug}
              >
                <span>Confirm Booking</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </CardContent>
          </Card>
        </div>
      </form>
    </div>
  );
}
