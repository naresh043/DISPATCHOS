import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  ASSIGNMENT_STATUSES,
  DELIVERY_STATUSES,
  DRIVER_AVAILABILITY_STATUSES,
  ERROR_CODES,
  VEHICLE_STATUSES,
} from '@dispatchos/shared';
import { InMemoryCacheStore, InProcessLock } from '../src/core/adapters/infra/index.js';
import {
  computeHaversineEstimate,
  type RoutingAdapter,
} from '../src/core/adapters/routing/routingAdapter.js';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/core/config/env.js';
import { createLogger } from '../src/core/config/logger.js';
import {
  DISPATCH_OFFER_TTL_MS,
  DispatchService,
} from '../src/modules/dispatch/dispatch.service.js';
import {
  rankDispatchCandidates,
  scoreDispatchCandidate,
} from '../src/modules/dispatch/scoringEngine.js';
import type {
  DeliveryRecord,
  DriverRecord,
  VehicleRecord,
} from '../src/core/db/repositories/types.js';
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
};

function makeDeliveryFixture(overrides: Partial<DeliveryRecord> = {}): DeliveryRecord {
  const now = new Date();
  return {
    id: 'del-1',
    organizationId: 'org-1',
    hubId: 'hub-1',
    zoneId: 'zone-1',
    customerId: null,
    intakeChannel: 'DASHBOARD',
    trackingToken: 'tok_test_1',
    externalReferenceId: null,
    pickup: {
      address: '100 Feet Road, Indiranagar',
      contactName: 'Store A',
      contactPhone: '+91 9876543210',
      location: { type: 'Point', coordinates: [77.6408, 12.9784] },
    },
    dropoff: {
      address: '80 Feet Road, Koramangala',
      contactName: 'Buyer B',
      contactPhone: '+91 9876543211',
      location: { type: 'Point', coordinates: [77.6245, 12.9352] },
    },
    package: { description: 'Parcel', weightKg: 2, priority: 'STANDARD' },
    pricing: {
      baseMinor: 4000,
      distanceMinor: 3000,
      totalMinor: 7000,
      currency: 'INR',
      distanceKm: 5,
      estimatedMinutes: 25,
    },
    paymentMethod: 'PREPAID',
    paymentStatus: 'PENDING',
    deliveryStatus: 'QUEUED',
    assignedDriverId: null,
    slaDeadlineAt: new Date(now.getTime() + 45 * 60_000),
    deliveredAt: null,
    statusHistory: [],
    rating: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeDriverFixture(overrides: Partial<DriverRecord> = {}): DriverRecord {
  const now = new Date();
  return {
    id: 'drv-1',
    organizationId: 'org-1',
    userId: 'usr-1',
    hubId: 'hub-1',
    vehicleId: 'veh-1',
    isVerified: true,
    availabilityStatus: DRIVER_AVAILABILITY_STATUSES.AVAILABLE,
    currentLocation: { type: 'Point', coordinates: [77.6408, 12.9784] },
    lastLocationAt: now,
    activeDeliveryCount: 0,
    pendingOfferCount: 0,
    maxConcurrentDeliveries: 2,
    reliabilityScore: 0.9,
    totalDeliveries: 10,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeVehicleFixture(overrides: Partial<VehicleRecord> = {}): VehicleRecord {
  const now = new Date();
  return {
    id: 'veh-1',
    organizationId: 'org-1',
    plateNumber: 'KA-01-EV-1001',
    type: 'SCOOTER',
    maxWeightKg: 10,
    maxVolumeLiters: 40,
    status: VEHICLE_STATUSES.ACTIVE,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

async function onboardAndVerifyDriver(params: {
  app: ReturnType<typeof createApp>;
  ownerToken: string;
  driversStore: Map<string, DriverRecord>;
  hubId: string;
  vehicleId: string;
  email: string;
  firstName: string;
  lat: number;
  lng: number;
  reliabilityScore?: number;
}) {
  const onboardRes = await request(params.app)
    .post('/api/v1/drivers/onboard')
    .set('Authorization', `Bearer ${params.ownerToken}`)
    .send({
      firstName: params.firstName,
      email: params.email,
      phone: `+91 98${Math.floor(10000000 + Math.random() * 89999999)}`,
      password: 'DriverPassword123!',
      hubId: params.hubId,
      vehicleId: params.vehicleId,
      maxConcurrentDeliveries: 2,
      isVerified: true,
    })
    .expect(201);

  const driverId = onboardRes.body.data.driver.id as string;
  const drvRecord = params.driversStore.get(driverId)!;
  drvRecord.currentLocation = {
    type: 'Point',
    coordinates: [params.lng, params.lat],
  };
  if (params.reliabilityScore !== undefined) {
    drvRecord.reliabilityScore = params.reliabilityScore;
  }

  const loginRes = await request(params.app)
    .post('/api/v1/auth/login')
    .send({ email: params.email, password: 'DriverPassword123!' })
    .expect(200);

  const token = loginRes.body.data.accessToken as string;

  // Driver toggles self-service availability via /drivers/me/availability
  await request(params.app)
    .patch('/api/v1/drivers/me/availability')
    .set('Authorization', `Bearer ${token}`)
    .send({ availabilityStatus: 'AVAILABLE' })
    .expect(200);

  return {
    driverId,
    token,
  };
}

describe('Phase 5 — Scoring Engine Unit Tests', () => {
  it('computes deterministic score 0.40D + 0.25W + 0.15C + 0.10Z + 0.10R accurately', () => {
    const delivery = makeDeliveryFixture({ package: { description: 'Box', weightKg: 5, priority: 'STANDARD' } });
    const driver = makeDriverFixture({
      currentLocation: { type: 'Point', coordinates: [77.6408, 12.9784] }, // 0 km away -> D = 1
      activeDeliveryCount: 0, // W = 1
      hubId: 'hub-1', // Z = 1
      reliabilityScore: 0.8, // R = 0.8
    });
    const vehicle = makeVehicleFixture({ maxWeightKg: 10 }); // utilization=0.5 -> C=0.875

    const scored = scoreDispatchCandidate({ delivery, driver, vehicle });
    expect(scored).not.toBeNull();
    expect(scored!.scoreBreakdown.proximity).toBe(1);
    expect(scored!.scoreBreakdown.workload).toBe(1);
    expect(scored!.scoreBreakdown.capacity).toBe(0.875);
    expect(scored!.scoreBreakdown.zone).toBe(1);
    expect(scored!.scoreBreakdown.reliability).toBe(0.8);
    // 0.40*1 + 0.25*1 + 0.15*0.875 + 0.10*1 + 0.10*0.8 = 0.96125 -> 0.961
    expect(scored!.scoreBreakdown.total).toBe(0.961);
  });

  it('excludes unverified, offline, overloaded, retired/underweight vehicle, excluded, and inactive members', () => {
    const delivery = makeDeliveryFixture({ package: { description: 'Heavy', weightKg: 8, priority: 'STANDARD' } });
    const vehicles = new Map<string, VehicleRecord>([
      ['veh-ok', makeVehicleFixture({ id: 'veh-ok', maxWeightKg: 12 })],
      ['veh-small', makeVehicleFixture({ id: 'veh-small', maxWeightKg: 4 })],
      ['veh-maint', makeVehicleFixture({ id: 'veh-maint', maxWeightKg: 20, status: 'MAINTENANCE' })],
    ]);

    const drivers: DriverRecord[] = [
      makeDriverFixture({ id: 'd-ok', userId: 'u-ok', vehicleId: 'veh-ok' }),
      makeDriverFixture({ id: 'd-unverified', userId: 'u-unv', vehicleId: 'veh-ok', isVerified: false }),
      makeDriverFixture({ id: 'd-offline', userId: 'u-off', vehicleId: 'veh-ok', availabilityStatus: 'OFFLINE' }),
      makeDriverFixture({ id: 'd-full', userId: 'u-full', vehicleId: 'veh-ok', activeDeliveryCount: 1, pendingOfferCount: 1, maxConcurrentDeliveries: 2 }),
      makeDriverFixture({ id: 'd-small', userId: 'u-sm', vehicleId: 'veh-small' }),
      makeDriverFixture({ id: 'd-maint', userId: 'u-mt', vehicleId: 'veh-maint' }),
      makeDriverFixture({ id: 'd-noveh', userId: 'u-nv', vehicleId: null }),
      makeDriverFixture({ id: 'd-excluded', userId: 'u-ex', vehicleId: 'veh-ok' }),
      makeDriverFixture({ id: 'd-suspended', userId: 'u-sus', vehicleId: 'veh-ok' }),
    ];

    const ranked = rankDispatchCandidates({
      delivery,
      drivers,
      vehiclesById: vehicles,
      excludedDriverIds: new Set(['d-excluded']),
      activeMemberUserIds: new Set(['u-ok', 'u-unv', 'u-off', 'u-full', 'u-sm', 'u-mt', 'u-nv', 'u-ex']),
    });

    expect(ranked.map((r) => r.driver.id)).toEqual(['d-ok']);
  });
});

describe('Phase 5 — Dispatch Engine API, Concurrency, Cascade & RBAC', () => {
  it('guarantees atomic single-winner auto-dispatch, accept/reject cascade, timeout escalation, manual reassignment, and scope isolation', async () => {
    const env = createTestEnv();
    const { repos, stores } = createTestRepositories();
    const emailService = new TestEmailService();
    const lock = new InProcessLock();
    const dispatchService = new DispatchService({ repos, lock });

    const app = createApp({
      env,
      logger: createLogger(env),
      repos,
      emailService,
      cacheStore: new InMemoryCacheStore(),
      distributedLock: lock,
      routingAdapter: deterministicRouting,
    });

    // Org 1 Owner + Hub 1 + Hub 2 + Vehicles
    const ownerRes = await request(app).post('/api/v1/auth/register').send({
      firstName: 'Ops',
      email: 'ops@dispatch-test.local',
      phone: '+91 9876500001',
      password: 'StrongPassword123!',
      accountType: 'BUSINESS_OWNER',
      organizationName: 'Dispatch Fleet',
      organizationSlug: 'dispatch-fleet',
    });
    const ownerToken = ownerRes.body.data.accessToken as string;

    const hub1 = (
      await request(app)
        .post('/api/v1/hubs')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Indiranagar Hub',
          code: 'IND-1',
          address: '100 Feet Road',
          location: { type: 'Point', coordinates: [77.6408, 12.9784] },
          serviceRadiusKm: 12,
        })
        .expect(201)
    ).body.data;

    const hub2 = (
      await request(app)
        .post('/api/v1/hubs')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Whitefield Hub',
          code: 'WFD-2',
          address: 'ITPL Main Road',
          location: { type: 'Point', coordinates: [77.75, 12.9698] },
          serviceRadiusKm: 12,
        })
        .expect(201)
    ).body.data;

    const makeVehicle = async (plate: string) =>
      (
        await request(app)
          .post('/api/v1/vehicles')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({
            plateNumber: plate,
            type: 'SCOOTER',
            maxWeightKg: 15,
            maxVolumeLiters: 45,
          })
          .expect(201)
      ).body.data.id as string;

    const [v1, v2, v3] = await Promise.all([
      makeVehicle('KA-01-A-001'),
      makeVehicle('KA-01-A-002'),
      makeVehicle('KA-01-A-003'),
    ]);

    // Driver 1 is right at pickup (best score); Driver 2 slightly farther; Driver 3 even farther
    const d1 = await onboardAndVerifyDriver({
      app,
      ownerToken,
      driversStore: stores.drivers,
      hubId: hub1.id,
      vehicleId: v1,
      email: 'd1@dispatch-test.local',
      firstName: 'Aarav',
      lat: 12.9784,
      lng: 77.6408,
    });
    const d2 = await onboardAndVerifyDriver({
      app,
      ownerToken,
      driversStore: stores.drivers,
      hubId: hub1.id,
      vehicleId: v2,
      email: 'd2@dispatch-test.local',
      firstName: 'Bhavya',
      lat: 12.985,
      lng: 77.65,
    });
    const d3 = await onboardAndVerifyDriver({
      app,
      ownerToken,
      driversStore: stores.drivers,
      hubId: hub1.id,
      vehicleId: v3,
      email: 'd3@dispatch-test.local',
      firstName: 'Chetan',
      lat: 13.0,
      lng: 77.665,
    });

    // Create delivery at Hub 1
    const del1 = (
      await request(app)
        .post('/api/v1/deliveries')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          hubId: hub1.id,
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
          package: { description: 'Medicines', weightKg: 2, priority: 'EXPRESS' },
          paymentMethod: 'PREPAID',
        })
        .expect(201)
    ).body.data;

    // Candidates list ranks Driver 1 (#1), Driver 2 (#2), Driver 3 (#3)
    const candRes = await request(app)
      .get(`/api/v1/dispatch/deliveries/${del1.id}/candidates`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(candRes.body.data.map((c: { driver: { id: string } }) => c.driver.id)).toEqual([
      d1.driverId,
      d2.driverId,
      d3.driverId,
    ]);

    // MANDATORY CONCURRENCY TEST: 5 parallel auto-assign requests -> EXACTLY ONE winner
    const raceResults = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app)
          .post('/api/v1/dispatch/auto-assign')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ deliveryId: del1.id })
      )
    );
    const winners = raceResults.filter((r) => r.status === 200);
    const conflicts = raceResults.filter((r) => r.status === 409);
    expect(winners).toHaveLength(1);
    expect(conflicts).toHaveLength(4);
    expect(conflicts.every((c) => c.body.error.code === ERROR_CODES.CONFLICT_DISPATCH_LOCKED)).toBe(
      true
    );

    const offer1 = winners[0]!.body.data;
    expect(offer1.driverId).toBe(d1.driverId);
    expect(offer1.status).toBe(ASSIGNMENT_STATUSES.OFFERED);

    // State invariant: while OFFERED, delivery MUST remain QUEUED with assignedDriverId=null
    const delRecord = stores.deliveries.get(del1.id)!;
    expect(delRecord.deliveryStatus).toBe(DELIVERY_STATUSES.QUEUED);
    expect(delRecord.assignedDriverId).toBeNull();
    expect(stores.drivers.get(d1.driverId)!.pendingOfferCount).toBe(1);

    // Driver 1 inbox shows incoming offer
    const d1Inbox = await request(app)
      .get('/api/v1/drivers/me/assignments')
      .set('Authorization', `Bearer ${d1.token}`)
      .expect(200);
    expect(d1Inbox.body.data.pendingOffers).toHaveLength(1);
    expect(d1Inbox.body.data.pendingOffers[0].assignment.id).toBe(offer1.id);

    // Driver 1 REJECTS -> cascades automatically to Driver 2!
    const rejectRes = await request(app)
      .post(`/api/v1/dispatch/offers/${offer1.id}/reject`)
      .set('Authorization', `Bearer ${d1.token}`)
      .send({ rejectionReason: 'Too far from pickup' })
      .expect(200);

    expect(rejectRes.body.data.assignment.status).toBe(ASSIGNMENT_STATUSES.REJECTED);
    expect(rejectRes.body.data.cascadedOffer.driverId).toBe(d2.driverId);
    expect(stores.drivers.get(d1.driverId)!.pendingOfferCount).toBe(0);
    expect(stores.drivers.get(d2.driverId)!.pendingOfferCount).toBe(1);

    const offer2Id = rejectRes.body.data.cascadedOffer.id as string;

    // Driver 2 times out after 45s -> worker expires & cascades to Driver 3 (Attempt #3)
    const after46s = new Date(Date.now() + DISPATCH_OFFER_TTL_MS + 1_000);
    const expiredCount1 = await dispatchService.processExpiredOffers(after46s);
    expect(expiredCount1).toBe(1);
    expect(stores.drivers.get(d2.driverId)!.pendingOfferCount).toBe(0);
    expect(stores.drivers.get(d3.driverId)!.pendingOfferCount).toBe(1);

    // Locate Driver 3's offer via inbox
    const d3Inbox = await request(app)
      .get('/api/v1/drivers/me/assignments')
      .set('Authorization', `Bearer ${d3.token}`)
      .expect(200);
    const offer3Id = d3Inbox.body.data.pendingOffers[0].assignment.id as string;
    expect(d3Inbox.body.data.pendingOffers[0].assignment.attemptNumber).toBe(3);

    // Wait: test Driver 3 accepts -> delivery becomes ASSIGNED, double accept returns 409
    const acceptRes = await request(app)
      .post(`/api/v1/dispatch/offers/${offer3Id}/accept`)
      .set('Authorization', `Bearer ${d3.token}`)
      .send({})
      .expect(200);
    expect(acceptRes.body.data.assignment.status).toBe(ASSIGNMENT_STATUSES.ACCEPTED);
    expect(acceptRes.body.data.delivery.deliveryStatus).toBe(DELIVERY_STATUSES.ASSIGNED);
    expect(acceptRes.body.data.delivery.assignedDriverId).toBe(d3.driverId);
    expect(stores.drivers.get(d3.driverId)!.pendingOfferCount).toBe(0);
    expect(stores.drivers.get(d3.driverId)!.activeDeliveryCount).toBe(1);

    // Duplicate accept rejected
    await request(app)
      .post(`/api/v1/dispatch/offers/${offer3Id}/accept`)
      .set('Authorization', `Bearer ${d3.token}`)
      .send({})
      .expect(409);

    // Ensure offer2 was indeed EXPIRED
    expect(stores.assignments.get(offer2Id)!.status).toBe(ASSIGNMENT_STATUSES.EXPIRED);

    // Manual REASSIGN override: swap del1 from Driver 3 -> Driver 1
    const manualRes = await request(app)
      .post('/api/v1/dispatch/assign')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        deliveryId: del1.id,
        driverId: d1.driverId,
        reason: 'Urgent VIP reassignment',
      })
      .expect(200);
    expect(manualRes.body.data.delivery.assignedDriverId).toBe(d1.driverId);
    expect(stores.drivers.get(d3.driverId)!.activeDeliveryCount).toBe(0);
    expect(stores.drivers.get(d1.driverId)!.activeDeliveryCount).toBe(1);
    expect(
      stores.auditLogs.some((a) => a.action === 'DISPATCH_MANUAL_REASSIGN')
    ).toBe(true);

    // Exhaustion / escalation test on a second delivery
    const del2 = (
      await request(app)
        .post('/api/v1/deliveries')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          hubId: hub1.id,
          pickup: {
            address: '100 Feet Road, Indiranagar',
            contactName: 'Store One',
            contactPhone: '+91 9876543210',
            location: { type: 'Point', coordinates: [77.6408, 12.9784] },
          },
          dropoff: {
            address: 'HSR Layout',
            contactName: 'Karan',
            contactPhone: '+91 9876543215',
            location: { type: 'Point', coordinates: [77.6412, 12.9121] },
          },
          package: { description: 'Documents', weightKg: 0.5, priority: 'STANDARD' },
          paymentMethod: 'COD',
        })
        .expect(201)
    ).body.data;

    // Auto-dispatch attempts 1 -> 2 -> 3 all expire -> escalation outbox event written
    await request(app)
      .post('/api/v1/dispatch/auto-assign')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ deliveryId: del2.id })
      .expect(200);

    for (let i = 1; i <= 3; i += 1) {
      await dispatchService.processExpiredOffers(
        new Date(Date.now() + i * (DISPATCH_OFFER_TTL_MS + 2_000))
      );
    }
    expect(
      stores.outboxEvents.some(
        (e) =>
          e.eventType === 'dispatch.escalation' &&
          e.payload['deliveryId'] === del2.id
      )
    ).toBe(true);

    // Cross-tenant IDOR protection: Org 2 cannot view or assign Org 1 deliveries
    const org2Res = await request(app).post('/api/v1/auth/register').send({
      firstName: 'Other',
      email: 'ops@other-org.local',
      phone: '+91 9876500999',
      password: 'StrongPassword123!',
      accountType: 'BUSINESS_OWNER',
      organizationName: 'Other Fleet',
      organizationSlug: 'other-fleet',
    });
    const org2Token = org2Res.body.data.accessToken as string;

    await request(app)
      .get(`/api/v1/dispatch/deliveries/${del1.id}/candidates`)
      .set('Authorization', `Bearer ${org2Token}`)
      .expect(404);

    // HUB_MANAGER scope restriction: manager of hub2 cannot view or auto-assign hub1 delivery
    const ownerOrgId = ownerRes.body.data.session.activeOrganizationId as string;
    await expect(
      dispatchService.getScoredCandidates(
        {
          organizationId: ownerOrgId,
          organization: stores.organizations.get(ownerOrgId)!,
          role: 'HUB_MANAGER',
          membershipId: 'm-hm2',
          hubIds: [hub2.id],
          permissions: [],
        },
        del2.id
      )
    ).rejects.toMatchObject({ code: ERROR_CODES.HUB_SCOPE_DENIED });

    await expect(
      dispatchService.autoAssignByOrg({
        organizationId: ownerRes.body.data.session.activeOrganizationId,
        deliveryId: del2.id,
        actorUserId: 'u-hm2',
        actorRole: 'HUB_MANAGER',
        allowedHubIds: [hub2.id],
      })
    ).rejects.toMatchObject({ code: ERROR_CODES.HUB_SCOPE_DENIED });
  });
});
