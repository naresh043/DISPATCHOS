import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  GLOBAL_ROLES,
  PERMISSIONS,
  TENANT_ROLES,
  type AuthSessionDto,
} from '@dispatchos/shared';
import { createAppStore } from '@/app/store';
import { setCredentials } from '@/features/auth/authSlice';
import { renderAppRoute } from './test-utils';

vi.mock('@/shared/components/maps/LeafletMap', () => ({
  LeafletMap: ({ ariaLabel }: { ariaLabel?: string }) => (
    <div data-testid="mock-leaflet-map" aria-label={ariaLabel ?? 'map'} />
  ),
}));

function buildSession(
  role: AuthSessionDto['tenantRole'],
  permissions: AuthSessionDto['permissions']
): AuthSessionDto {
  return {
    user: {
      id: '507f1f77bcf86cd799439001',
      firstName: 'Ops',
      lastName: 'Lead',
      email: 'ops@metrorush.local',
      name: 'Ops Lead',
      phone: '+91 9876543210',
      avatarUrl: null,
      isEmailVerified: true,
      isActive: true,
      globalRole: GLOBAL_ROLES.USER,
      status: 'ACTIVE',
      lastLoginAt: null,
      passwordChangedAt: null,
      savedAddresses: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    activeOrganizationId: '507f1f77bcf86cd799439010',
    activeOrganization: {
      id: '507f1f77bcf86cd799439010',
      name: 'MetroRush Logistics',
      slug: 'metrorush',
      status: 'ACTIVE',
      role: role ?? TENANT_ROLES.CUSTOMER,
      membershipStatus: 'ACTIVE',
      hubIds: [],
    },
    tenantRole: role,
    hubIds: [],
    permissions,
    availableOrganizations: [],
  };
}

const SAMPLE_DELIVERY = {
  id: '507f1f77bcf86cd799439099',
  organizationId: '507f1f77bcf86cd799439010',
  hubId: '507f1f77bcf86cd799439020',
  zoneId: null,
  customerId: null,
  intakeChannel: 'DASHBOARD',
  trackingToken: 'tok_dispatch_001',
  externalReferenceId: 'ORD-501',
  pickup: {
    address: '100 Feet Road, Indiranagar',
    contactName: 'Store One',
    contactPhone: '+91 9876543210',
    location: { type: 'Point', coordinates: [77.6408, 12.9784] },
  },
  dropoff: {
    address: '80 Feet Road, Koramangala',
    contactName: 'Riya',
    contactPhone: '+91 9876543211',
    location: { type: 'Point', coordinates: [77.6245, 12.9352] },
  },
  package: { description: 'Critical Medicines', weightKg: 1.5, priority: 'EXPRESS' },
  pricing: {
    baseMinor: 4000,
    distanceMinor: 3000,
    totalMinor: 7000,
    currency: 'INR',
    distanceKm: 5.2,
    estimatedMinutes: 22,
  },
  paymentMethod: 'PREPAID',
  paymentStatus: 'PENDING',
  deliveryStatus: 'QUEUED',
  assignedDriverId: null,
  slaDeadlineAt: new Date(Date.now() + 45 * 60_000).toISOString(),
  deliveredAt: null,
  statusHistory: [],
  rating: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  activeOffer: null,
  attemptsCount: 0,
};

const SAMPLE_DRIVER = {
  id: '507f1f77bcf86cd799439030',
  organizationId: '507f1f77bcf86cd799439010',
  userId: '507f1f77bcf86cd799439001',
  hubId: '507f1f77bcf86cd799439020',
  hubName: 'Indiranagar Central Hub',
  vehicleId: '507f1f77bcf86cd799439040',
  vehiclePlate: 'KA-01-EV-1001',
  user: {
    id: '507f1f77bcf86cd799439001',
    name: 'Aarav Rider',
    email: 'aarav@metrorush.local',
    phone: '+91 9876543219',
    isActive: true,
  },
  isVerified: true,
  availabilityStatus: 'AVAILABLE',
  currentLocation: { type: 'Point', coordinates: [77.6408, 12.9784] },
  lastLocationAt: null,
  activeDeliveryCount: 0,
  pendingOfferCount: 0,
  maxConcurrentDeliveries: 2,
  reliabilityScore: 0.96,
  totalDeliveries: 142,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('Phase 5 — Dispatch Console & Driver Offer Inbox UI', () => {
  it('renders DispatchConsolePage queue, scored candidates, and triggers Auto-Dispatch', async () => {
    let autoDispatchCalled = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof Request
            ? input.url
            : String(input);
      const method = init?.method ?? (input instanceof Request ? input.method : 'GET');

      if (url.includes('/dispatch/queue')) {
        return new Response(
          JSON.stringify({
            success: true,
            message: 'OK',
            data: {
              deliveries: [SAMPLE_DELIVERY],
              drivers: [SAMPLE_DRIVER],
              pendingOffers: [],
            },
            meta: { requestId: 'q1' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('/candidates')) {
        return new Response(
          JSON.stringify({
            success: true,
            message: 'OK',
            data: [
              {
                driver: SAMPLE_DRIVER,
                distanceKm: 0.4,
                scoreBreakdown: {
                  proximity: 0.98,
                  workload: 1,
                  capacity: 0.85,
                  zone: 1,
                  reliability: 0.96,
                  total: 0.965,
                },
              },
            ],
            meta: { requestId: 'c1' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('/dispatch/auto-assign') && method === 'POST') {
        autoDispatchCalled = true;
        return new Response(
          JSON.stringify({
            success: true,
            message: 'Offer sent',
            data: {
              id: '507f1f77bcf86cd799439088',
              organizationId: SAMPLE_DELIVERY.organizationId,
              deliveryId: SAMPLE_DELIVERY.id,
              driverId: SAMPLE_DRIVER.id,
              assignedBy: 'AUTO',
              assignedByUserId: SAMPLE_DRIVER.userId,
              scoreBreakdown: null,
              status: 'OFFERED',
              attemptNumber: 1,
              offeredAt: new Date().toISOString(),
              expiresAt: new Date(Date.now() + 45_000).toISOString(),
              respondedAt: null,
              rejectionReason: null,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
            meta: { requestId: 'a1' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({
          success: true,
          message: 'OK',
          data: [],
          meta: { page: 1, limit: 100, total: 0, totalPages: 1, requestId: 'x' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const store = createAppStore();
    store.dispatch(
      setCredentials({
        accessToken: 'valid-token',
        expiresInSeconds: 900,
        session: buildSession(TENANT_ROLES.DISPATCHER, [
          PERMISSIONS.ORG_READ,
          PERMISSIONS.DISPATCH_READ,
          PERMISSIONS.DISPATCH_ASSIGN,
          PERMISSIONS.HUBS_READ,
          PERMISSIONS.ZONES_READ,
        ]),
      })
    );

    const user = userEvent.setup();
    renderAppRoute(['/app/dispatch'], { store });

    expect(await screen.findByText('ORD-501')).toBeInTheDocument();
    expect(await screen.findByText('Aarav Rider')).toBeInTheDocument();
    expect(screen.getByText('97')).toBeInTheDocument(); // rounded score 0.965 -> 97

    await user.click(screen.getByRole('button', { name: /Auto-Dispatch/i }));
    await waitFor(() => {
      expect(autoDispatchCalled).toBe(true);
    });
  });

  it('renders incoming 45s offer card inside DriverPortalPage with Accept and Reject controls', async () => {
    let accepted = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof Request
            ? input.url
            : String(input);
      const method = init?.method ?? (input instanceof Request ? input.method : 'GET');

      if (url.includes('/drivers/me/assignments')) {
        return new Response(
          JSON.stringify({
            success: true,
            message: 'OK',
            data: {
              pendingOffers: accepted
                ? []
                : [
                    {
                      assignment: {
                        id: '507f1f77bcf86cd799439088',
                        organizationId: SAMPLE_DELIVERY.organizationId,
                        deliveryId: SAMPLE_DELIVERY.id,
                        driverId: SAMPLE_DRIVER.id,
                        assignedBy: 'AUTO',
                        assignedByUserId: null,
                        scoreBreakdown: {
                          proximity: 0.9,
                          workload: 1,
                          capacity: 0.8,
                          zone: 1,
                          reliability: 0.95,
                          total: 0.925,
                        },
                        status: 'OFFERED',
                        attemptNumber: 1,
                        offeredAt: new Date().toISOString(),
                        expiresAt: new Date(Date.now() + 40_000).toISOString(),
                        respondedAt: null,
                        rejectionReason: null,
                        createdAt: new Date().toISOString(),
                        updatedAt: new Date().toISOString(),
                      },
                      delivery: SAMPLE_DELIVERY,
                    },
                  ],
              activeDeliveries: accepted
                ? [{ ...SAMPLE_DELIVERY, deliveryStatus: 'ASSIGNED', assignedDriverId: SAMPLE_DRIVER.id }]
                : [],
              recentAssignments: [],
            },
            meta: { requestId: 'da1' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('/accept') && method === 'POST') {
        accepted = true;
        return new Response(
          JSON.stringify({
            success: true,
            message: 'Accepted',
            data: {
              assignment: { id: '507f1f77bcf86cd799439088', status: 'ACCEPTED' },
              delivery: { ...SAMPLE_DELIVERY, deliveryStatus: 'ASSIGNED' },
            },
            meta: { requestId: 'acc1' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({
          success: true,
          message: 'OK',
          data: SAMPLE_DRIVER,
          meta: { requestId: 'dp1' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const store = createAppStore();
    store.dispatch(
      setCredentials({
        accessToken: 'valid-token',
        expiresInSeconds: 900,
        session: buildSession(TENANT_ROLES.DELIVERY_PARTNER, [
          PERMISSIONS.DRIVERS_SELF_MANAGE,
          PERMISSIONS.DISPATCH_OFFER_RESPOND,
        ]),
      })
    );

    const user = userEvent.setup();
    renderAppRoute(['/driver'], { store });

    expect(await screen.findByText(/Incoming Offer #1/i)).toBeInTheDocument();
    expect(screen.getByText('Critical Medicines')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reject/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Accept Offer/i }));
    expect(await screen.findByText('Active Deliveries')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Head to Pickup/i })).toBeInTheDocument();
  });
});
