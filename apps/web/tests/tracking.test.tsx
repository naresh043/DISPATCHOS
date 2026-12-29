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

function buildDriverSession(): AuthSessionDto {
  return {
    user: {
      id: '507f1f77bcf86cd799439001',
      firstName: 'Rohan',
      lastName: 'Rider',
      email: 'rohan@metrorush.local',
      name: 'Rohan Rider',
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
      role: TENANT_ROLES.DELIVERY_PARTNER,
      membershipStatus: 'ACTIVE',
      hubIds: [],
    },
    tenantRole: TENANT_ROLES.DELIVERY_PARTNER,
    hubIds: [],
    permissions: [
      PERMISSIONS.DRIVERS_SELF_MANAGE,
      PERMISSIONS.TRACKING_LOCATION_WRITE,
    ],
    availableOrganizations: [],
  };
}

describe('Phase 6 — Live Tracking HUD & Driver Route Simulator UI', () => {
  it('renders PublicTrackingPage with milestone stepper, Fit Route HUD, ETA card, and Privacy badge', async () => {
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
              routeSource: 'osrm',
              latestLocation: {
                lat: 12.96,
                lng: 77.63,
                heading: 185,
                speedKmh: 31,
                etaMinutes: 12,
                updatedAt: new Date().toISOString(),
              },
              trail: [
                { lat: 12.9784, lng: 77.6408 },
                { lat: 12.96, lng: 77.63 },
              ],
            },
            meta: { requestId: 'r-rt' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          success: true,
          message: 'OK',
          data: {
            trackingToken: 'tok_live_9876543210',
            organizationName: 'MetroRush',
            deliveryStatus: 'IN_TRANSIT',
            pickupSummary: {
              address: 'Indiranagar Hub',
              location: { type: 'Point', coordinates: [77.6408, 12.9784] },
            },
            dropoffSummary: {
              address: 'Koramangala 4th Block',
              location: { type: 'Point', coordinates: [77.6245, 12.9352] },
            },
            estimatedMinutes: 18,
            slaDeadlineAt: new Date(Date.now() + 30 * 60_000).toISOString(),
            deliveredAt: null,
            driverSummary: {
              firstName: 'Rohan',
              vehicleType: 'SCOOTER',
              maskedPhone: '••••••3210',
              currentLocation: { type: 'Point', coordinates: [77.63, 12.96] },
            },
            timeline: [
              { status: 'QUEUED', timestamp: '2026-12-29T04:00:00.000Z' },
              { status: 'IN_TRANSIT', timestamp: '2026-12-29T04:15:00.000Z' },
            ],
          },
          meta: { requestId: 'r-tr' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    renderAppRoute(['/track/tok_live_9876543210']);
    expect(await screen.findByText('MetroRush')).toBeInTheDocument();
    expect(await screen.findByText('12 min')).toBeInTheDocument(); // live ETA overrides static
    expect(screen.getByText('31 km/h')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Fit Route/i })).toBeInTheDocument();
    expect(screen.getByText(/Privacy Protected/i)).toBeInTheDocument();
  });

  it('starts Driver Portal Simulate Route Movement and posts live GPS ping via HTTP fallback', async () => {
    let pingPosted = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof Request
            ? input.url
            : String(input);
      const method = init?.method ?? (input instanceof Request ? input.method : 'GET');

      if (url.includes('/tracking/location') && method === 'POST') {
        pingPosted = true;
        return new Response(
          JSON.stringify({
            success: true,
            message: 'OK',
            data: {
              driverId: '507f1f77bcf86cd799439030',
              deliveryId: null,
              lat: 12.9784,
              lng: 77.6408,
              heading: 180,
              speedKmh: 28,
              etaMinutes: null,
              updatedAt: new Date().toISOString(),
            },
            meta: { requestId: 'p1' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('/drivers/me/assignments')) {
        return new Response(
          JSON.stringify({
            success: true,
            message: 'OK',
            data: {
              pendingOffers: [],
              activeDeliveries: [],
              recentAssignments: [],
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
          data: {
            id: '507f1f77bcf86cd799439030',
            organizationId: '507f1f77bcf86cd799439010',
            userId: '507f1f77bcf86cd799439001',
            hubId: '507f1f77bcf86cd799439020',
            hubName: 'Indiranagar Central Hub',
            vehicleId: '507f1f77bcf86cd799439040',
            vehiclePlate: 'KA-01-EV-1001',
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
          },
          meta: { requestId: 'd1' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const store = createAppStore();
    store.dispatch(
      setCredentials({
        accessToken: 'valid-token',
        expiresInSeconds: 900,
        session: buildDriverSession(),
      })
    );

    const user = userEvent.setup();
    renderAppRoute(['/driver'], { store });

    expect(await screen.findByText(/Live GPS Broadcaster/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Simulate Route/i }));

    expect(await screen.findByRole('button', { name: /Stop Sim/i })).toBeInTheDocument();
    await waitFor(() => {
      expect(pingPosted).toBe(true);
    });

    // Cleanly stop simulation before unmount
    await user.click(screen.getByRole('button', { name: /Stop Sim/i }));
  });
});
