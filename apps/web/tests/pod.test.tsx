import { screen } from '@testing-library/react';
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
      firstName: 'Test',
      lastName: 'User',
      email: 'test@pod.local',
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
      name: 'PodFleet',
      slug: 'podfleet',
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

const ARRIVED_DELIVERY = {
  id: '507f1f77bcf86cd799439099',
  organizationId: '507f1f77bcf86cd799439010',
  hubId: '507f1f77bcf86cd799439020',
  zoneId: null,
  customerId: '507f1f77bcf86cd799439001',
  intakeChannel: 'CUSTOMER_PORTAL',
  trackingToken: 'trk_pod_000111222',
  externalReferenceId: 'POD-701',
  pickup: {
    address: 'Indiranagar Hub',
    contactName: 'Store',
    contactPhone: '+91 9876543210',
    location: { type: 'Point', coordinates: [77.6408, 12.9784] },
  },
  dropoff: {
    address: 'Koramangala 4th Block',
    contactName: 'Priya',
    contactPhone: '+91 9876500099',
    location: { type: 'Point', coordinates: [77.6245, 12.9352] },
  },
  package: { description: 'Medicine Box', weightKg: 1.0, priority: 'EXPRESS' },
  pricing: {
    baseMinor: 4000,
    distanceMinor: 3000,
    totalMinor: 7000,
    currency: 'INR',
    distanceKm: 4.5,
    estimatedMinutes: 20,
  },
  paymentMethod: 'COD',
  paymentStatus: 'PENDING',
  deliveryStatus: 'ARRIVED',
  assignedDriverId: '507f1f77bcf86cd799439030',
  slaDeadlineAt: new Date(Date.now() + 30 * 60_000).toISOString(),
  deliveredAt: null,
  statusHistory: [],
  rating: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('Phase 7 — Driver POD Sheet & Customer OTP UI', () => {
  it('renders Customer Handover OTP tiles inside CustomerOrdersPage for active orders', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof Request
            ? input.url
            : String(input);

      if (url.includes('/otp')) {
        return new Response(
          JSON.stringify({
            success: true,
            message: 'OK',
            data: {
              otp: '482913',
              expiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
              verified: false,
            },
            meta: { requestId: 'otp1' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({
          success: true,
          message: 'OK',
          data: [ARRIVED_DELIVERY],
          meta: { page: 1, limit: 30, total: 1, totalPages: 1, requestId: 'co1' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const store = createAppStore();
    store.dispatch(
      setCredentials({
        accessToken: 'cust-tok',
        expiresInSeconds: 900,
        session: buildSession(TENANT_ROLES.CUSTOMER, [
          PERMISSIONS.DELIVERIES_READ,
          PERMISSIONS.DELIVERIES_CREATE,
        ]),
      })
    );

    renderAppRoute(['/customer/orders'], { store });
    expect(await screen.findByText('Handover OTP')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(screen.getByText('8')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('opens PodCompletionSheet with 6-digit OTP inputs, photo upload, COD button, and signature pad on ARRIVED delivery', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof Request
            ? input.url
            : String(input);

      if (url.includes('/drivers/me/assignments')) {
        return new Response(
          JSON.stringify({
            success: true,
            message: 'OK',
            data: {
              pendingOffers: [],
              activeDeliveries: [ARRIVED_DELIVERY],
              recentAssignments: [],
            },
            meta: { requestId: 'a1' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('/proof')) {
        return new Response(
          JSON.stringify({
            success: true,
            message: 'No proof yet',
            data: null,
            meta: { requestId: 'pr1' },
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
            hubName: 'Indiranagar Hub',
            vehicleId: '507f1f77bcf86cd799439040',
            vehiclePlate: 'KA-01-POD-1',
            isVerified: true,
            availabilityStatus: 'AVAILABLE',
            currentLocation: { type: 'Point', coordinates: [77.6245, 12.9352] },
            lastLocationAt: null,
            activeDeliveryCount: 1,
            pendingOfferCount: 0,
            maxConcurrentDeliveries: 2,
            reliabilityScore: 0.96,
            totalDeliveries: 10,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
          meta: { requestId: 'dp1' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const store = createAppStore();
    store.dispatch(
      setCredentials({
        accessToken: 'drv-tok',
        expiresInSeconds: 900,
        session: buildSession(TENANT_ROLES.DELIVERY_PARTNER, [
          PERMISSIONS.DRIVERS_SELF_MANAGE,
          PERMISSIONS.POD_SUBMIT,
        ]),
      })
    );

    const user = userEvent.setup();
    renderAppRoute(['/driver'], { store });

    const podBtn = await screen.findByRole('button', {
      name: /Complete POD \(OTP \/ Photo\)/i,
    });
    expect(screen.getByRole('button', { name: /Report Delivery Issue/i })).toBeInTheDocument();

    await user.click(podBtn);
    expect(await screen.findByText('Proof of Delivery (POD)')).toBeInTheDocument();
    expect(screen.getByLabelText('OTP digit 1')).toBeInTheDocument();
    expect(screen.getByLabelText('OTP digit 6')).toBeInTheDocument();
    expect(screen.getByText(/Mark Cash Paid/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Recipient digital signature pad/i)).toBeInTheDocument();
  });
});
