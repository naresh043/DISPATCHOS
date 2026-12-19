import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ERROR_CODES } from '../src/errors/index.js';
import {
  acceptOfferSchema,
  apiErrorResponseSchema,
  createApiResponseSchema,
  createDeliverySchema,
  createOrganizationSchema,
  createZoneSchema,
  deliveryFilterQuerySchema,
  loginSchema,
  paginationQuerySchema,
  publicTrackingSchema,
  registerSchema,
  rejectOfferSchema,
  updateDeliverySchema,
} from '../src/schemas/index.js';

const validObjectId = '507f1f77bcf86cd799439011';

describe('Shared Zod Validation Schemas', () => {
  it('validates auth registration and login payloads and rejects extra fields', () => {
    const validReg = registerSchema.parse({
      name: 'Ada Lovelace',
      email: 'ADA@EXAMPLE.COM',
      phone: '+91 9876543210',
      password: 'StrongPassword123',
      accountType: 'BUSINESS_OWNER',
      organizationName: 'Acme Logistics',
      organizationSlug: 'acme-logistics',
    });
    expect(validReg.email).toBe('ada@example.com');

    // Missing organizationName for BUSINESS_OWNER
    expect(() =>
      registerSchema.parse({
        name: 'Ada',
        email: 'ada@example.com',
        phone: '+91 9876543210',
        password: 'StrongPassword123',
        accountType: 'BUSINESS_OWNER',
      })
    ).toThrow();

    // Mass-assignment attempt (globalRole injection)
    expect(() =>
      registerSchema.parse({
        name: 'Ada',
        email: 'ada@example.com',
        phone: '+91 9876543210',
        password: 'StrongPassword123',
        globalRole: 'SUPER_ADMIN',
      })
    ).toThrow();

    expect(
      loginSchema.safeParse({ email: 'user@test.com', password: 'secret' }).success
    ).toBe(true);
    expect(
      loginSchema.safeParse({ email: 'not-an-email', password: '' }).success
    ).toBe(false);
  });

  it('validates organization creation and polygon zones', () => {
    const org = createOrganizationSchema.parse({
      name: 'Metro Express',
      slug: 'metro-express',
    });
    expect(org.slug).toBe('metro-express');

    expect(
      createOrganizationSchema.safeParse({ name: 'X', slug: 'Invalid Slug!' }).success
    ).toBe(false);

    const validZone = createZoneSchema.safeParse({
      hubId: validObjectId,
      name: 'Downtown Core',
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [77.59, 12.97],
            [77.61, 12.97],
            [77.61, 12.99],
            [77.59, 12.97],
          ],
        ],
      },
      baseFeeMinor: 5000,
      perKmFeeMinor: 1200,
      slaMinutes: 45,
    });
    expect(validZone.success).toBe(true);

    // Unclosed polygon must fail
    const unclosedZone = createZoneSchema.safeParse({
      hubId: validObjectId,
      name: 'Broken Zone',
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [77.59, 12.97],
            [77.61, 12.97],
            [77.61, 12.99],
            [77.59, 12.98],
          ],
        ],
      },
      baseFeeMinor: 5000,
      perKmFeeMinor: 1200,
    });
    expect(unclosedZone.success).toBe(false);
  });

  it('validates delivery creation/updates and blocks client-injected organizationId', () => {
    const deliveryPayload = {
      pickup: {
        address: '12 MG Road, Bengaluru',
        contactName: 'Pickup Contact',
        contactPhone: '+91 9876500001',
        location: { type: 'Point' as const, coordinates: [77.5946, 12.9716] as [number, number] },
      },
      dropoff: {
        address: '45 Indiranagar, Bengaluru',
        contactName: 'Dropoff Contact',
        contactPhone: '+91 9876500002',
        location: { type: 'Point' as const, coordinates: [77.6412, 12.9784] as [number, number] },
      },
      package: {
        description: 'Medical documents',
        weightKg: 1.5,
      },
    };

    expect(createDeliverySchema.safeParse(deliveryPayload).success).toBe(true);

    // Client attempting to pass organizationId in body must be rejected
    expect(
      createDeliverySchema.safeParse({
        ...deliveryPayload,
        organizationId: validObjectId,
      }).success
    ).toBe(false);

    expect(
      updateDeliverySchema.safeParse({
        package: { weightKg: 2.0 },
      }).success
    ).toBe(true);
  });

  it('validates offer accept/reject, pagination, and API envelope schemas', () => {
    expect(acceptOfferSchema.safeParse({}).success).toBe(true);
    expect(rejectOfferSchema.safeParse({ rejectionReason: 'Vehicle breakdown' }).success).toBe(true);
    expect(rejectOfferSchema.safeParse({ rejectionReason: 'No' }).success).toBe(false);

    const pageParsed = paginationQuerySchema.parse({ page: '2', limit: '50' });
    expect(pageParsed.page).toBe(2);
    expect(pageParsed.limit).toBe(50);

    expect(
      deliveryFilterQuerySchema.safeParse({ status: 'QUEUED', page: 1, limit: 10 }).success
    ).toBe(true);

    const okSchema = createApiResponseSchema(z.object({ id: z.string() }));
    expect(
      okSchema.safeParse({
        success: true,
        message: 'OK',
        data: { id: '123' },
        meta: { requestId: 'req-1' },
      }).success
    ).toBe(true);

    expect(
      apiErrorResponseSchema.safeParse({
        success: false,
        message: 'Denied',
        error: { code: ERROR_CODES.TENANT_CROSS_ACCESS_DENIED },
        meta: { requestId: 'req-2' },
      }).success
    ).toBe(true);
  });

  it('prevents OTP or customerId leakage in publicTrackingSchema', () => {
    const validTracking = {
      trackingToken: 'trk_1234567890abcdef',
      organizationName: 'Acme Logistics',
      deliveryStatus: 'IN_TRANSIT',
      pickupSummary: {
        address: '12 MG Road',
        location: { type: 'Point' as const, coordinates: [77.59, 12.97] as [number, number] },
      },
      dropoffSummary: {
        address: '45 Indiranagar',
        location: { type: 'Point' as const, coordinates: [77.64, 12.98] as [number, number] },
      },
      estimatedMinutes: 18,
      slaDeadlineAt: '2026-12-19T12:00:00.000Z',
      deliveredAt: null,
      driverSummary: null,
      timeline: [{ status: 'CREATED', timestamp: '2026-12-19T10:00:00.000Z' }],
    };

    expect(publicTrackingSchema.safeParse(validTracking).success).toBe(true);
    expect(
      publicTrackingSchema.safeParse({ ...validTracking, otp: '123456' }).success
    ).toBe(false);
    expect(
      publicTrackingSchema.safeParse({ ...validTracking, otpHash: 'abc' }).success
    ).toBe(false);
    expect(
      publicTrackingSchema.safeParse({ ...validTracking, customerId: validObjectId }).success
    ).toBe(false);
    expect(
      publicTrackingSchema.safeParse({ ...validTracking, customerEmail: 'secret@example.com' }).success
    ).toBe(false);
    expect(
      publicTrackingSchema.safeParse({ ...validTracking, organizationId: validObjectId }).success
    ).toBe(false);
  });
});
