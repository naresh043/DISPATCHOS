import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  DRIVER_AVAILABILITY_STATUSES,
  GLOBAL_ROLES,
  PERMISSIONS,
  TENANT_ROLES,
  type AuthSessionDto,
  type DriverAvailabilityStatus,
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
      firstName: 'Test',
      lastName: 'User',
      email: 'test@metrorush.local',
      name: 'Test User',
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

describe('Phase 3 — Fleet & Driver Portal UI', () => {
  it('renders HubsPage for authorized users and displays hub records from API', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(
        JSON.stringify({
          success: true,
          message: 'Hubs retrieved successfully',
          data: [
            {
              id: '507f1f77bcf86cd799439020',
              organizationId: '507f1f77bcf86cd799439010',
              name: 'Indiranagar Central Hub',
              code: 'BLR-IND-01',
              address: '100 Feet Road, Bengaluru',
              location: { type: 'Point', coordinates: [77.6408, 12.9784] },
              serviceRadiusKm: 8,
              isActive: true,
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
          ],
          meta: { page: 1, limit: 100, total: 1, totalPages: 1, requestId: 'r1' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const store = createAppStore();
    store.dispatch(
      setCredentials({
        accessToken: 'valid-token',
        expiresInSeconds: 900,
        session: buildSession(TENANT_ROLES.BUSINESS_OWNER, [
          PERMISSIONS.ORG_READ,
          PERMISSIONS.HUBS_READ,
          PERMISSIONS.HUBS_WRITE,
        ]),
      })
    );

    renderAppRoute(['/app/hubs'], { store });
    expect(await screen.findByText('Indiranagar Central Hub')).toBeInTheDocument();
    expect(screen.getByText('BLR-IND-01')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add Hub/i })).toBeInTheDocument();
  });

  it('redirects CUSTOMER away from /app/hubs to /unauthorized', async () => {
    const store = createAppStore();
    store.dispatch(
      setCredentials({
        accessToken: 'valid-token',
        expiresInSeconds: 900,
        session: buildSession(TENANT_ROLES.CUSTOMER, [
          PERMISSIONS.DELIVERIES_READ,
          PERMISSIONS.DELIVERIES_CREATE,
        ]),
      })
    );

    renderAppRoute(['/app/hubs'], { store });
    expect(await screen.findByText(/Access Denied/i)).toBeInTheDocument();
  });

  it('renders DriverPortalPage and toggles driver availability for verified driver', async () => {
    let currentStatus: DriverAvailabilityStatus = DRIVER_AVAILABILITY_STATUSES.OFFLINE;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
      if (url.includes('/drivers/me/availability') && method === 'PATCH') {
        currentStatus = DRIVER_AVAILABILITY_STATUSES.AVAILABLE;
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
            availabilityStatus: currentStatus,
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
          meta: { requestId: 'r2' },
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
        ]),
      })
    );

    const user = userEvent.setup();
    renderAppRoute(['/driver'], { store });
    expect(await screen.findByText('Indiranagar Central Hub')).toBeInTheDocument();
    expect(screen.getByText('KA-01-EV-1001')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Available/i }));
    expect(await screen.findByText('AVAILABLE')).toBeInTheDocument();
  });
});
