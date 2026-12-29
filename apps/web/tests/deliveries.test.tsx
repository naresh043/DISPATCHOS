import { screen } from '@testing-library/react';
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

function buildOwnerSession(): AuthSessionDto {
  return {
    user: {
      id: '507f1f77bcf86cd799439001',
      firstName: 'Ada',
      lastName: 'Ops',
      email: 'ops@metrorush.local',
      name: 'Ada Ops',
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
      name: 'MetroRush',
      slug: 'metrorush',
      status: 'ACTIVE',
      role: TENANT_ROLES.BUSINESS_OWNER,
      membershipStatus: 'ACTIVE',
      hubIds: [],
    },
    tenantRole: TENANT_ROLES.BUSINESS_OWNER,
    hubIds: [],
    permissions: [
      PERMISSIONS.ORG_READ,
      PERMISSIONS.HUBS_READ,
      PERMISSIONS.DELIVERIES_READ,
      PERMISSIONS.DELIVERIES_CREATE,
      PERMISSIONS.DELIVERIES_CANCEL,
      PERMISSIONS.DELIVERIES_STATUS_UPDATE,
      PERMISSIONS.APIKEYS_MANAGE,
    ],
    availableOrganizations: [],
  };
}

describe('Phase 4 — Deliveries, Integrations & Public Tracking UI', () => {
  it('renders DeliveriesPage with delivery records and New Delivery / Import CSV actions', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (url.includes('/hubs')) {
        return new Response(
          JSON.stringify({
            success: true,
            message: 'OK',
            data: [],
            meta: { page: 1, limit: 100, total: 0, totalPages: 1, requestId: 'r1' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          success: true,
          message: 'OK',
          data: [
            {
              id: '507f1f77bcf86cd799439099',
              organizationId: '507f1f77bcf86cd799439010',
              hubId: '507f1f77bcf86cd799439020',
              zoneId: null,
              customerId: null,
              intakeChannel: 'DASHBOARD',
              trackingToken: 'trk_abcdef1234567890',
              externalReferenceId: 'ORD-2026',
              pickup: {
                address: '100 Feet Road, Indiranagar',
                contactName: 'Store One',
                contactPhone: '+91 9876543210',
                location: { type: 'Point', coordinates: [77.6408, 12.9784] },
              },
              dropoff: {
                address: '80 Feet Road, Koramangala',
                contactName: 'Riya Sen',
                contactPhone: '+91 9876543211',
                location: { type: 'Point', coordinates: [77.6245, 12.9352] },
              },
              package: { description: 'Medical kit', weightKg: 1.5, priority: 'EXPRESS' },
              pricing: {
                baseMinor: 4000,
                distanceMinor: 5000,
                totalMinor: 12150,
                currency: 'INR',
                distanceKm: 5.0,
                estimatedMinutes: 22,
              },
              paymentMethod: 'PREPAID',
              paymentStatus: 'PENDING',
              deliveryStatus: 'QUEUED',
              assignedDriverId: null,
              slaDeadlineAt: '2026-12-29T05:00:00.000Z',
              deliveredAt: null,
              statusHistory: [],
              rating: null,
              createdAt: '2026-12-29T04:00:00.000Z',
              updatedAt: '2026-12-29T04:00:00.000Z',
            },
          ],
          meta: { page: 1, limit: 50, total: 1, totalPages: 1, requestId: 'r2' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const store = createAppStore();
    store.dispatch(
      setCredentials({
        accessToken: 'tok',
        expiresInSeconds: 900,
        session: buildOwnerSession(),
      })
    );

    renderAppRoute(['/app/deliveries'], { store });
    expect(await screen.findByText('ORD-2026')).toBeInTheDocument();
    expect(screen.getByText('Medical kit')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Import CSV/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /New Delivery/i })).toBeInTheDocument();
  });

  it('renders public /track/:token without login and shows zero-PII notice', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof Request
            ? input.url
            : String(input);
      if (url.includes('/route')) {
        return new Response(
          JSON.stringify({
            success: true,
            message: 'OK',
            data: {
              routePolyline: [
                [77.6408, 12.9784],
                [77.6245, 12.9352],
              ],
              routeSource: 'interpolated-fallback',
              latestLocation: null,
              trail: [],
            },
            meta: { requestId: 'r-route' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          success: true,
          message: 'OK',
          data: {
            trackingToken: 'public_token_1234567890',
            organizationName: 'MetroRush',
            deliveryStatus: 'IN_TRANSIT',
            pickupSummary: {
              address: 'Indiranagar',
              location: { type: 'Point', coordinates: [77.6408, 12.9784] },
            },
            dropoffSummary: {
              address: 'Koramangala',
              location: { type: 'Point', coordinates: [77.6245, 12.9352] },
            },
            estimatedMinutes: 18,
            slaDeadlineAt: '2026-12-29T05:00:00.000Z',
            deliveredAt: null,
            driverSummary: {
              firstName: 'Rohan',
              vehicleType: 'SCOOTER',
              maskedPhone: '••••••0101',
              currentLocation: { type: 'Point', coordinates: [77.63, 12.95] },
            },
            timeline: [{ status: 'IN_TRANSIT', timestamp: '2026-12-29T04:15:00.000Z' }],
          },
          meta: { requestId: 'r3' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    renderAppRoute(['/track/public_token_1234567890']);
    expect(await screen.findByText('MetroRush')).toBeInTheDocument();
    expect(screen.getByText(/Zero-PII public view/i)).toBeInTheDocument();
    expect(screen.getByText('Rohan')).toBeInTheDocument();
  });
});
