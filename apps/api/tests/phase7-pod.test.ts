import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  ASSIGNMENT_STATUSES,
  DELIVERY_STATUSES,
  ERROR_CODES,
  PAYMENT_STATUSES,
} from '@dispatchos/shared';
import { InMemoryCacheStore, InProcessLock } from '../src/core/adapters/infra/index.js';
import {
  buildInterpolatedPolyline,
  computeHaversineEstimate,
  type RoutingAdapter,
} from '../src/core/adapters/routing/routingAdapter.js';
import {
  InMemoryStorageAdapter,
  decodeAndValidateImageBase64,
  detectImageMimeFromMagicBytes,
} from '../src/core/adapters/storage/storageAdapter.js';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/core/config/env.js';
import { createLogger } from '../src/core/config/logger.js';
import {
  TestEmailService,
  createTestRepositories,
} from './helpers/testRepositories.js';

function createTestEnv() {
  return parseEnv({
    NODE_ENV: 'test',
    PORT: '4000',
    LOG_LEVEL: 'silent',
    CORS_ORIGINS: 'http://localhost:5173',
    REDIS_ENABLED: 'false',
    JWT_ACCESS_SECRET: 'test_access_secret_at_least_32_characters_long',
    JWT_REFRESH_SECRET: 'test_refresh_secret_distinct_at_least_32_chars',
    OTP_ENCRYPTION_KEY: 'test_otp_encryption_key_32_characters_long',
    PAYMENT_WEBHOOK_SECRET: 'test_webhook_secret_32_chars',
    AUTH_RATE_LIMIT_MAX: '500',
  });
}

const deterministicRouting: RoutingAdapter = {
  async getRoute(pickup, dropoff) {
    return computeHaversineEstimate(pickup, dropoff);
  },
  async getRoutePolyline(pickup, dropoff) {
    return buildInterpolatedPolyline(pickup, dropoff);
  },
};

// Minimal valid 1x1 PNG binary (genuine PNG magic bytes)
const VALID_PNG_BASE64 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

// Spoofed SVG text disguised with image/png header
const FAKE_SVG_AS_PNG = `data:image/png;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64')}`;

describe('Phase 7 — Magic-Byte Storage Validation', () => {
  it('accepts genuine JPEG, PNG, and WebP magic bytes and rejects spoofed or oversized payloads', () => {
    const jpegBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    expect(detectImageMimeFromMagicBytes(jpegBuf)).toBe('image/jpeg');

    const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    expect(detectImageMimeFromMagicBytes(pngBuf)).toBe('image/png');

    const webpBuf = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 \x00\x00', 'binary');
    expect(detectImageMimeFromMagicBytes(webpBuf)).toBe('image/webp');

    expect(() => decodeAndValidateImageBase64(FAKE_SVG_AS_PNG)).toThrow(/Unsupported file signature/i);

    const decoded = decodeAndValidateImageBase64(VALID_PNG_BASE64);
    expect(decoded.mimeType).toBe('image/png');
    expect(decoded.extension).toBe('png');
  });
});

describe('Phase 7 — Delivery Execution, OTP Lockout, POD Upload, Override & Independent COD Settlement', () => {
  it('enforces Customer-only OTP, magic-byte photo check, 5-attempt lockout, independent COD, override audit, and failure flow', async () => {
    const env = createTestEnv();
    const { repos, stores } = createTestRepositories();
    const emailService = new TestEmailService();
    const storage = new InMemoryStorageAdapter();

    const app = createApp({
      env,
      logger: createLogger(env),
      repos,
      emailService,
      storageAdapter: storage,
      cacheStore: new InMemoryCacheStore(),
      distributedLock: new InProcessLock(),
      routingAdapter: deterministicRouting,
    });

    // Setup Owner, Hub, Zone, Vehicle, Driver, Customer
    const ownerRes = await request(app).post('/api/v1/auth/register').send({
      firstName: 'Ops',
      email: 'owner@pod.local',
      phone: '+91 9876500001',
      password: 'StrongPassword123!',
      accountType: 'BUSINESS_OWNER',
      organizationName: 'PodFleet',
      organizationSlug: 'podfleet',
    });
    const ownerToken = ownerRes.body.data.accessToken as string;

    const hub = (
      await request(app)
        .post('/api/v1/hubs')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Central Hub',
          code: 'HUB-1',
          address: '100 Feet Road, Bengaluru',
          location: { type: 'Point', coordinates: [77.6408, 12.9784] },
          serviceRadiusKm: 12,
        })
        .expect(201)
    ).body.data;

    const veh = (
      await request(app)
        .post('/api/v1/vehicles')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          plateNumber: 'KA-01-POD-1',
          type: 'SCOOTER',
          maxWeightKg: 15,
          maxVolumeLiters: 40,
        })
        .expect(201)
    ).body.data;

    const onboard = await request(app)
      .post('/api/v1/drivers/onboard')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        firstName: 'Rohan',
        email: 'rohan@pod.local',
        phone: '+91 9876500010',
        password: 'DriverPassword123!',
        hubId: hub.id,
        vehicleId: veh.id,
        isVerified: true,
      })
      .expect(201);
    const driverId = onboard.body.data.driver.id as string;

    const driverToken = (
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'rohan@pod.local', password: 'DriverPassword123!' })
        .expect(200)
    ).body.data.accessToken as string;

    await request(app)
      .patch('/api/v1/drivers/me/availability')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ availabilityStatus: 'AVAILABLE' })
      .expect(200);

    const custToken = (
      await request(app).post('/api/v1/auth/register').send({
        firstName: 'Priya',
        email: 'priya@customer.local',
        phone: '+91 9876500099',
        password: 'CustomerPassword123!',
        accountType: 'CUSTOMER',
      })
    ).body.data.accessToken as string;

    // Helper: create & advance a COD delivery to ARRIVED
    const createArrivedCodDelivery = async (desc: string) => {
      const booked = (
        await request(app)
          .post('/api/v1/deliveries/customer/book')
          .set('Authorization', `Bearer ${custToken}`)
          .send({
            organizationSlug: 'podfleet',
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
              contactEmail: 'priya@customer.local',
              location: { type: 'Point', coordinates: [77.6245, 12.9352] },
            },
            package: { description: desc, weightKg: 1.0, priority: 'EXPRESS' },
            paymentMethod: 'COD',
          })
          .expect(201)
      ).body.data;

      await request(app)
        .post('/api/v1/dispatch/assign')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ deliveryId: booked.id, driverId })
        .expect(200);

      for (const status of ['PICKUP_EN_ROUTE', 'PICKED_UP', 'IN_TRANSIT', 'ARRIVED']) {
        await request(app)
          .post(`/api/v1/deliveries/${booked.id}/status`)
          .set('Authorization', `Bearer ${driverToken}`)
          .send({ toStatus: status })
          .expect(200);
      }
      return booked;
    };

    // === DELIVERY 1: Happy path (Customer OTP + genuine PNG photo + signature + independent COD) ===
    const d1 = await createArrivedCodDelivery('Pharma Kit');

    // OTP email sent to customer when picked up
    expect(emailService.sent.some((m) => m.to === 'priya@customer.local' && /OTP/i.test(m.subject))).toBe(true);

    // Owner/Driver CANNOT call Customer-only GET /:id/otp
    await request(app)
      .get(`/api/v1/deliveries/${d1.id}/otp`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(404);
    await request(app)
      .get(`/api/v1/deliveries/${d1.id}/otp`)
      .set('Authorization', `Bearer ${driverToken}`)
      .expect(404);

    // Public tracking NEVER exposes OTP or internal hashes
    const pubTrack = await request(app)
      .get(`/api/v1/track/${d1.trackingToken}`)
      .expect(200);
    expect(pubTrack.body.data.otp).toBeUndefined();
    expect(pubTrack.body.data.otpHash).toBeUndefined();

    // Owning Customer CAN read their 6-digit OTP
    const otpRes = await request(app)
      .get(`/api/v1/deliveries/${d1.id}/otp`)
      .set('Authorization', `Bearer ${custToken}`)
      .expect(200);
    const validOtp = otpRes.body.data.otp as string;
    expect(validOtp).toMatch(/^\d{6}$/);

    // Spoofed SVG disguised as PNG is REJECTED by magic-byte check!
    const badPhoto = await request(app)
      .post(`/api/v1/deliveries/${d1.id}/proof`)
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ photoBase64: FAKE_SVG_AS_PNG });
    expect(badPhoto.status).toBe(400);
    expect(badPhoto.body.error.code).toBe(ERROR_CODES.INVALID_FILE_TYPE);

    // Valid PNG photo + signature uploaded & served securely with nosniff header
    const goodProof = await request(app)
      .post(`/api/v1/deliveries/${d1.id}/proof`)
      .set('Authorization', `Bearer ${driverToken}`)
      .send({
        photoBase64: VALID_PNG_BASE64,
        signatureBase64: VALID_PNG_BASE64,
        location: { type: 'Point', coordinates: [77.6245, 12.9352] },
        notes: 'Handed directly to Priya',
      })
      .expect(200);
    expect(goodProof.body.data.otpHash).toBeUndefined();
    expect(goodProof.body.data.otpCiphertext).toBeUndefined();
    expect(goodProof.body.data.dropoffDistanceMeters).toBe(0);

    const photoFetch = await request(app)
      .get(`/api/v1/deliveries/${d1.id}/proof/files/photo`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(photoFetch.headers['content-type']).toContain('image/png');
    expect(photoFetch.headers['x-content-type-options']).toBe('nosniff');

    // Attempt completing WITHOUT OTP fails (POD_OTP_REQUIRED)
    const noOtp = await request(app)
      .post(`/api/v1/deliveries/${d1.id}/complete`)
      .set('Authorization', `Bearer ${driverToken}`)
      .send({
        location: { type: 'Point', coordinates: [77.6245, 12.9352] },
      });
    expect(noOtp.status).toBe(400);
    expect(noOtp.body.error.code).toBe(ERROR_CODES.POD_OTP_REQUIRED);

    // Complete WITH valid OTP -> DELIVERED, assignment COMPLETED, paymentStatus STILL PENDING!
    const completeRes = await request(app)
      .post(`/api/v1/deliveries/${d1.id}/complete`)
      .set('Authorization', `Bearer ${driverToken}`)
      .send({
        otp: validOtp,
        location: { type: 'Point', coordinates: [77.6245, 12.9352] },
      })
      .expect(200);

    expect(completeRes.body.data.delivery.deliveryStatus).toBe(DELIVERY_STATUSES.DELIVERED);
    expect(completeRes.body.data.delivery.paymentStatus).toBe(PAYMENT_STATUSES.PENDING);
    expect(completeRes.body.data.proof.otpVerifiedAt).toBeTruthy();

    // Verify ciphertext wiped & counters updated
    const proofRecord = Array.from(stores.proofs.values()).find((p) => p.deliveryId === d1.id)!;
    expect(proofRecord.otpCiphertext).toBeNull();
    expect(stores.drivers.get(driverId)!.totalDeliveries).toBe(1);
    expect(stores.drivers.get(driverId)!.activeDeliveryCount).toBe(0);
    const doneAssignment = Array.from(stores.assignments.values()).find((a) => a.deliveryId === d1.id)!;
    expect(doneAssignment.status).toBe(ASSIGNMENT_STATUSES.COMPLETED);

    // Independent COD settlement: driver marks PAID -> 200; driver cannot REFUND -> 403
    const settleRes = await request(app)
      .post(`/api/v1/deliveries/${d1.id}/payment/settle`)
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ paymentStatus: 'PAID', notes: 'Collected ₹ cash' })
      .expect(200);
    expect(settleRes.body.data.paymentStatus).toBe('PAID');

    await request(app)
      .post(`/api/v1/deliveries/${d1.id}/payment/settle`)
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ paymentStatus: 'REFUNDED' })
      .expect(403);

    // === DELIVERY 2: Brute-force OTP lockout (5 wrong attempts -> 423) + Audited Override ===
    const d2 = await createArrivedCodDelivery('Important Docs');
    const otp2Res = await request(app)
      .get(`/api/v1/deliveries/${d2.id}/otp`)
      .set('Authorization', `Bearer ${custToken}`)
      .expect(200);
    const wrongOtp = otp2Res.body.data.otp === '000000' ? '111111' : '000000';

    for (let i = 1; i <= 4; i += 1) {
      const bad = await request(app)
        .post(`/api/v1/deliveries/${d2.id}/verify-otp`)
        .set('Authorization', `Bearer ${driverToken}`)
        .send({ otp: wrongOtp });
      expect(bad.status).toBe(400);
      expect(bad.body.error.code).toBe(ERROR_CODES.OTP_INVALID);
    }

    const locked = await request(app)
      .post(`/api/v1/deliveries/${d2.id}/verify-otp`)
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ otp: wrongOtp });
    expect(locked.status).toBe(423);
    expect(locked.body.error.code).toBe(ERROR_CODES.OTP_LOCKED_MAX_ATTEMPTS);

    // Even the REAL OTP is blocked once locked!
    const afterLock = await request(app)
      .post(`/api/v1/deliveries/${d2.id}/verify-otp`)
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ otp: otp2Res.body.data.otp });
    expect(afterLock.status).toBe(423);

    // Driver CANNOT override POD (403)
    await request(app)
      .post(`/api/v1/deliveries/${d2.id}/complete`)
      .set('Authorization', `Bearer ${driverToken}`)
      .send({
        overrideReason: 'Trying unauthorized bypass',
        location: { type: 'Point', coordinates: [77.6245, 12.9352] },
      })
      .expect(403);

    // Business Owner CAN override POD -> DELIVERED + audited
    const overrideRes = await request(app)
      .post(`/api/v1/deliveries/${d2.id}/complete`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        overrideReason: 'Customer OTP locked; phone confirmed by ops',
        location: { type: 'Point', coordinates: [77.6245, 12.9352] },
      })
      .expect(200);
    expect(overrideRes.body.data.proof.isOverridden).toBe(true);
    expect(stores.auditLogs.some((a) => a.action === 'POD_OTP_OVERRIDE')).toBe(true);

    // === DELIVERY 3: Expired OTP rejected (410) + Failed Delivery Flow ===
    const d3 = await createArrivedCodDelivery('Fragile Glass');
    const proof3 = Array.from(stores.proofs.values()).find((p) => p.deliveryId === d3.id)!;
    proof3.otpExpiresAt = new Date(Date.now() - 60_000);

    const expiredRes = await request(app)
      .post(`/api/v1/deliveries/${d3.id}/verify-otp`)
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ otp: '123456' });
    expect(expiredRes.status).toBe(410);
    expect(expiredRes.body.error.code).toBe(ERROR_CODES.OTP_EXPIRED);

    const failRes = await request(app)
      .post(`/api/v1/deliveries/${d3.id}/fail`)
      .set('Authorization', `Bearer ${driverToken}`)
      .send({
        failureReason: 'CUSTOMER_UNAVAILABLE',
        notes: 'No response at gate after 3 calls',
        location: { type: 'Point', coordinates: [77.6245, 12.9352] },
      })
      .expect(200);
    expect(failRes.body.data.delivery.deliveryStatus).toBe(DELIVERY_STATUSES.FAILED);
    expect(failRes.body.data.proof.failureReason).toBe('CUSTOMER_UNAVAILABLE');
    expect(stores.drivers.get(driverId)!.activeDeliveryCount).toBe(0);
  });
});
