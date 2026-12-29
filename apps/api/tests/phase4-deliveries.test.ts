import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ERROR_CODES } from '@dispatchos/shared';
import { InMemoryCacheStore } from '../src/core/adapters/infra/index.js';
import {
  computeHaversineEstimate,
  type RoutingAdapter,
} from '../src/core/adapters/routing/routingAdapter.js';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/core/config/env.js';
import { createLogger } from '../src/core/config/logger.js';
import { parseCsvToObjects } from '../src/modules/deliveries/csvParser.js';
import { TestEmailService, createTestRepositories } from './helpers/testRepositories.js';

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
};

const SAMPLE_PICKUP = {
  address: '100 Feet Road, Indiranagar, Bengaluru',
  contactName: 'Store One',
  contactPhone: '+91 9876543210',
  location: { type: 'Point' as const, coordinates: [77.6408, 12.9784] as [number, number] },
};

const SAMPLE_DROPOFF = {
  address: '80 Feet Road, Koramangala, Bengaluru',
  contactName: 'Riya Sen',
  contactPhone: '+91 9876543211',
  location: { type: 'Point' as const, coordinates: [77.6245, 12.9352] as [number, number] },
};

describe('Phase 4 — Deliveries, CSV, Customer Portal, External API & Public Tracking', () => {
  it('parses RFC-4180 CSV rows with quoted commas accurately', () => {
    const csv =
      'externalReferenceId,pickupAddress\nORD-1,"100 Feet Road, Indiranagar, BLR"\nORD-2,"MG Road, ""Suite A"""';
    const rows = parseCsvToObjects(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.values['pickupAddress']).toBe('100 Feet Road, Indiranagar, BLR');
    expect(rows[1]?.values['pickupAddress']).toBe('MG Road, "Suite A"');
  });

  it('supports all 3 intake channels, idempotency replay/mismatch, CSV partial+atomic, state machine, customer rating, and sanitized tracking', async () => {
    const env = createTestEnv();
    const { repos, stores } = createTestRepositories();
    const app = createApp({
      env,
      logger: createLogger(env),
      repos,
      emailService: new TestEmailService(),
      cacheStore: new InMemoryCacheStore(),
      routingAdapter: deterministicRouting,
      geocodingAdapter: {
        async search(q) {
          return [{ label: `${q}, Bengaluru`, lat: 12.9784, lng: 77.6408 }];
        },
        async reverse(lat, lng) {
          return { label: 'Indiranagar, Bengaluru', lat, lng };
        },
      },
    });

    // Register Business Owner + Hub + Zone
    const ownerRes = await request(app).post('/api/v1/auth/register').send({
      firstName: 'Owner',
      email: 'ops@metrorush.local',
      phone: '+91 9876500001',
      password: 'StrongPassword123!',
      accountType: 'BUSINESS_OWNER',
      organizationName: 'MetroRush',
      organizationSlug: 'metrorush',
    });
    const ownerToken = ownerRes.body.data.accessToken as string;

    const hub = (
      await request(app)
        .post('/api/v1/hubs')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Indiranagar Hub',
          code: 'IND-01',
          address: '100 Feet Road, Bengaluru',
          location: { type: 'Point', coordinates: [77.6408, 12.9784] },
          serviceRadiusKm: 10,
        })
    ).body.data;

    await request(app)
      .post('/api/v1/zones')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        hubId: hub.id,
        name: 'Indiranagar Core',
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [77.61, 12.95],
              [77.67, 12.95],
              [77.67, 13.0],
              [77.61, 13.0],
              [77.61, 12.95],
            ],
          ],
        },
        baseFeeMinor: 4000,
        perKmFeeMinor: 1000,
        slaMinutes: 40,
      })
      .expect(201);

    // Quote uses matched zone + express multiplier
    const quoteRes = await request(app)
      .post('/api/v1/deliveries/quote')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        organizationSlug: 'metrorush',
        pickupLocation: SAMPLE_PICKUP.location,
        dropoffLocation: SAMPLE_DROPOFF.location,
        weightKg: 1.5,
        priority: 'EXPRESS',
      });
    expect(quoteRes.status).toBe(200);
    expect(quoteRes.body.data.zoneName).toBe('Indiranagar Core');
    expect(quoteRes.body.data.expressSurchargeMinor).toBeGreaterThan(0);

    // Intake 1a: Dashboard manual creation -> starts QUEUED with statusHistory + outboxEvent
    const dashRes = await request(app)
      .post('/api/v1/deliveries')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        pickup: SAMPLE_PICKUP,
        dropoff: SAMPLE_DROPOFF,
        package: { description: 'Medicines', weightKg: 1.2, priority: 'EXPRESS' },
        paymentMethod: 'COD',
      });
    expect(dashRes.status).toBe(201);
    const d1 = dashRes.body.data;
    expect(d1.deliveryStatus).toBe('QUEUED');
    expect(d1.paymentStatus).toBe('PENDING');
    expect(d1.statusHistory).toHaveLength(2);
    expect(stores.outboxEvents.some((e) => e.aggregateId === d1.id)).toBe(true);

    // Invalid state transition rejected (QUEUED -> PICKED_UP is illegal)
    const badTrans = await request(app)
      .post(`/api/v1/deliveries/${d1.id}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ toStatus: 'PICKED_UP' });
    expect(badTrans.status).toBe(409);
    expect(badTrans.body.error.code).toBe(ERROR_CODES.INVALID_STATE_TRANSITION);

    // Intake 1b: Bulk CSV atomic fails cleanly when 1 row invalid
    const badCsv = [
      'externalReferenceId,pickupAddress,pickupContactName,pickupContactPhone,pickupLat,pickupLng,dropoffAddress,dropoffContactName,dropoffContactPhone,dropoffLat,dropoffLng,packageDescription,weightKg,priority,paymentMethod',
      'CSV-OK,"100 Feet Road, Indiranagar",Aarav,+91 9876543210,12.9784,77.6408,"80 Feet Road, Koramangala",Riya,+91 9876543211,12.9352,77.6245,"Books",1.0,STANDARD,PREPAID',
      'CSV-BAD,"100 Feet Road, Indiranagar",Aarav,+91 9876543210,999,77.6408,"80 Feet Road, Koramangala",Riya,+91 9876543211,12.9352,77.6245,"Bad Lat",-5,STANDARD,PREPAID',
    ].join('\n');

    const atomicRes = await request(app)
      .post('/api/v1/deliveries/bulk-csv')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ csvText: badCsv, mode: 'atomic' });
    expect(atomicRes.status).toBe(200);
    expect(atomicRes.body.data.createdCount).toBe(0);
    expect(atomicRes.body.data.failedCount).toBe(1);

    // Bulk CSV partial creates valid row and reports invalid row
    const partialRes = await request(app)
      .post('/api/v1/deliveries/bulk-csv')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ csvText: badCsv, mode: 'partial' });
    expect(partialRes.status).toBe(201);
    expect(partialRes.body.data.createdCount).toBe(1);
    expect(partialRes.body.data.failedCount).toBe(1);

    // Intake 2: Customer Portal booking auto-creates CUSTOMER membership
    const custReg = await request(app).post('/api/v1/auth/register').send({
      firstName: 'Customer',
      email: 'cust@example.com',
      phone: '+91 9876599999',
      password: 'CustomerPassword123!',
      accountType: 'CUSTOMER',
    });
    const custToken = custReg.body.data.accessToken as string;

    const bookRes = await request(app)
      .post('/api/v1/deliveries/customer/book')
      .set('Authorization', `Bearer ${custToken}`)
      .send({
        organizationSlug: 'metrorush',
        pickup: SAMPLE_PICKUP,
        dropoff: SAMPLE_DROPOFF,
        package: { description: 'Laptop charger', weightKg: 0.5, priority: 'STANDARD' },
        paymentMethod: 'PREPAID',
      });
    expect(bookRes.status).toBe(201);
    const custOrder = bookRes.body.data;

    // Customer cannot cancel another order or rate before DELIVERED
    const earlyRate = await request(app)
      .post(`/api/v1/deliveries/${custOrder.id}/rate`)
      .set('Authorization', `Bearer ${custToken}`)
      .send({ score: 5, comment: 'Great' });
    expect(earlyRate.status).toBe(409);

    // Public tracking returns sanitized DTO with ZERO PII / ZERO OTP
    const trackRes = await request(app).get(`/api/v1/track/${custOrder.trackingToken}`);
    expect(trackRes.status).toBe(200);
    expect(trackRes.body.data.organizationName).toBe('MetroRush');
    expect(trackRes.body.data.otp).toBeUndefined();
    expect(trackRes.body.data.customerId).toBeUndefined();
    expect(trackRes.body.data.organizationId).toBeUndefined();

    // Customer cancels own queued order
    const cancelRes = await request(app)
      .post(`/api/v1/deliveries/customer/${custOrder.id}/cancel`)
      .set('Authorization', `Bearer ${custToken}`)
      .send({ reason: 'Changed my mind' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.deliveryStatus).toBe('CANCELLED');

    // Intake 3: Developer API Key + External Merchant Intake + Idempotency
    const keyRes = await request(app)
      .post('/api/v1/organizations/api-keys')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'ERP Test', scopes: ['deliveries:write', 'deliveries:read'] });
    expect(keyRes.status).toBe(201);
    const rawKey = keyRes.body.data.rawKey as string;
    const apiKeyId = keyRes.body.data.apiKey.id as string;

    const listKeys = await request(app)
      .get('/api/v1/organizations/api-keys')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(listKeys.body.data[0].rawKey).toBeUndefined();
    expect(listKeys.body.data[0].keyHash).toBeUndefined();

    const extPayload = {
      externalReferenceId: 'ERP-555',
      hubCode: 'IND-01',
      pickup: SAMPLE_PICKUP,
      dropoff: SAMPLE_DROPOFF,
      package: { description: 'Shopify Box', weightKg: 2.0, priority: 'STANDARD' },
      paymentMethod: 'PREPAID',
    };

    // Missing idempotency key -> 400
    const noIdem = await request(app)
      .post('/api/v1/integrations/deliveries')
      .set('x-api-key', rawKey)
      .send(extPayload);
    expect(noIdem.status).toBe(400);

    // Valid ingestion -> 201
    const ext1 = await request(app)
      .post('/api/v1/integrations/deliveries')
      .set('x-api-key', rawKey)
      .set('idempotency-key', 'idem-key-555')
      .send(extPayload);
    expect(ext1.status).toBe(201);

    // Replay with identical key & payload -> same delivery, zero duplicate
    const extReplay = await request(app)
      .post('/api/v1/integrations/deliveries')
      .set('x-api-key', rawKey)
      .set('idempotency-key', 'idem-key-555')
      .send(extPayload);
    expect(extReplay.status).toBe(201);
    expect(extReplay.headers['x-idempotent-replay']).toBe('true');
    expect(extReplay.body.data.id).toBe(ext1.body.data.id);

    // Replay with same key & DIFFERENT payload -> 409 IDEMPOTENCY_PAYLOAD_MISMATCH
    const extMismatch = await request(app)
      .post('/api/v1/integrations/deliveries')
      .set('x-api-key', rawKey)
      .set('idempotency-key', 'idem-key-555')
      .send({ ...extPayload, externalReferenceId: 'ERP-999' });
    expect(extMismatch.status).toBe(409);
    expect(extMismatch.body.error.code).toBe(ERROR_CODES.IDEMPOTENCY_PAYLOAD_MISMATCH);

    // Revoke API key -> immediate 401
    await request(app)
      .delete(`/api/v1/organizations/api-keys/${apiKeyId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    const afterRevoke = await request(app)
      .post('/api/v1/integrations/deliveries')
      .set('x-api-key', rawKey)
      .set('idempotency-key', 'idem-key-777')
      .send({ ...extPayload, externalReferenceId: 'ERP-777' });
    expect(afterRevoke.status).toBe(401);
  });
});
