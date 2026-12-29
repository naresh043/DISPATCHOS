import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ERROR_CODES } from '@dispatchos/shared';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/core/config/env.js';
import { createLogger } from '../src/core/config/logger.js';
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

async function registerOwner(
  app: ReturnType<typeof createApp>,
  email: string,
  orgName: string,
  slug: string
) {
  const res = await request(app).post('/api/v1/auth/register').send({
    firstName: 'Owner',
    lastName: slug,
    email,
    phone: '+91 9876543210',
    password: 'StrongPassword123!',
    accountType: 'BUSINESS_OWNER',
    organizationName: orgName,
    organizationSlug: slug,
  });
  expect(res.status).toBe(201);
  return {
    token: res.body.data.accessToken as string,
    orgId: res.body.data.session.activeOrganizationId as string,
  };
}

describe('Phase 3 — Hubs, Geofenced Zones, Vehicles, Drivers & Member Revocation', () => {
  it('enforces hub CRUD, duplicate codes, cross-tenant isolation, polygon lookup, and soft disable', async () => {
    const env = createTestEnv();
    const { repos } = createTestRepositories();
    const emailService = new TestEmailService();
    const app = createApp({ env, logger: createLogger(env), repos, emailService });

    const tenantA = await registerOwner(app, 'a@fleet.local', 'Tenant A', 'tenant-a');
    const tenantB = await registerOwner(app, 'b@fleet.local', 'Tenant B', 'tenant-b');

    const hubRes = await request(app)
      .post('/api/v1/hubs')
      .set('Authorization', `Bearer ${tenantA.token}`)
      .send({
        name: 'Indiranagar Hub',
        code: 'blr-ind-01',
        address: '100 Feet Road, Bengaluru',
        location: { type: 'Point', coordinates: [77.6408, 12.9784] },
        serviceRadiusKm: 8,
      });
    expect(hubRes.status).toBe(201);
    expect(hubRes.body.data.code).toBe('BLR-IND-01');
    const hubId = hubRes.body.data.id as string;

    // Duplicate code within same org fails
    const dupHub = await request(app)
      .post('/api/v1/hubs')
      .set('Authorization', `Bearer ${tenantA.token}`)
      .send({
        name: 'Duplicate Hub',
        code: 'BLR-IND-01',
        address: 'Another street',
        location: { type: 'Point', coordinates: [77.64, 12.97] },
      });
    expect(dupHub.status).toBe(409);

    // Tenant B cannot read or mutate Tenant A's hub
    const crossRead = await request(app)
      .get(`/api/v1/hubs/${hubId}`)
      .set('Authorization', `Bearer ${tenantB.token}`);
    expect(crossRead.status).toBe(404);

    // Unclosed polygon fails validation
    const badPoly = await request(app)
      .post('/api/v1/zones')
      .set('Authorization', `Bearer ${tenantA.token}`)
      .send({
        hubId,
        name: 'Open Zone',
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [77.62, 12.96],
              [77.66, 12.96],
              [77.66, 12.99],
              [77.62, 12.99],
            ],
          ],
        },
        baseFeeMinor: 4000,
        perKmFeeMinor: 1200,
        slaMinutes: 45,
      });
    expect(badPoly.status).toBe(400);

    // Valid closed polygon zone
    const zoneRes = await request(app)
      .post('/api/v1/zones')
      .set('Authorization', `Bearer ${tenantA.token}`)
      .send({
        hubId,
        name: 'Indiranagar Core',
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [77.62, 12.96],
              [77.66, 12.96],
              [77.66, 12.995],
              [77.62, 12.995],
              [77.62, 12.96],
            ],
          ],
        },
        baseFeeMinor: 4000,
        perKmFeeMinor: 1200,
        slaMinutes: 40,
      });
    expect(zoneRes.status).toBe(201);
    const zoneId = zoneRes.body.data.id as string;

    // Point inside matches Tenant A zone, NOT Tenant B
    const lookupHit = await request(app)
      .get('/api/v1/zones/lookup?lat=12.978&lng=77.64')
      .set('Authorization', `Bearer ${tenantA.token}`);
    expect(lookupHit.status).toBe(200);
    expect(lookupHit.body.data.matched).toBe(true);
    expect(lookupHit.body.data.zone.id).toBe(zoneId);

    const lookupMiss = await request(app)
      .get('/api/v1/zones/lookup?lat=12.9&lng=77.5')
      .set('Authorization', `Bearer ${tenantA.token}`);
    expect(lookupMiss.status).toBe(200);
    expect(lookupMiss.body.data.matched).toBe(false);

    const lookupTenantB = await request(app)
      .get('/api/v1/zones/lookup?lat=12.978&lng=77.64')
      .set('Authorization', `Bearer ${tenantB.token}`);
    expect(lookupTenantB.status).toBe(200);
    expect(lookupTenantB.body.data.matched).toBe(false);

    // Soft-disable zone excludes it from lookup
    const disableRes = await request(app)
      .delete(`/api/v1/zones/${zoneId}`)
      .set('Authorization', `Bearer ${tenantA.token}`);
    expect(disableRes.status).toBe(200);
    expect(disableRes.body.data.isActive).toBe(false);

    const afterDisable = await request(app)
      .get('/api/v1/zones/lookup?lat=12.978&lng=77.64')
      .set('Authorization', `Bearer ${tenantA.token}`);
    expect(afterDisable.body.data.matched).toBe(false);
  });

  it('supports combined driver onboarding, verification gate, suspend/reactivate, HUB_MANAGER scope, and DELETE /members/:id', async () => {
    const env = createTestEnv();
    const { repos, stores } = createTestRepositories();
    const emailService = new TestEmailService();
    const app = createApp({ env, logger: createLogger(env), repos, emailService });

    const owner = await registerOwner(app, 'owner@ops.local', 'Ops Corp', 'ops-corp');

    const hub1 = (
      await request(app)
        .post('/api/v1/hubs')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({
          name: 'North Hub',
          code: 'HUB-N',
          address: 'North Street',
          location: { type: 'Point', coordinates: [77.6, 13.0] },
        })
    ).body.data;
    const hub2 = (
      await request(app)
        .post('/api/v1/hubs')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({
          name: 'South Hub',
          code: 'HUB-S',
          address: 'South Street',
          location: { type: 'Point', coordinates: [77.6, 12.9] },
        })
    ).body.data;

    const vehicle = (
      await request(app)
        .post('/api/v1/vehicles')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({
          plateNumber: 'KA-01-XY-9999',
          type: 'SCOOTER',
          maxWeightKg: 25,
          maxVolumeLiters: 55,
        })
    ).body.data;

    // Onboard driver WITHOUT password -> sends setup email
    const onboardRes = await request(app)
      .post('/api/v1/drivers/onboard')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        firstName: 'Ravi',
        lastName: 'Kumar',
        email: 'ravi@ops.local',
        phone: '+91 9876500111',
        hubId: hub1.id,
        vehicleId: vehicle.id,
        isVerified: false,
      });
    expect(onboardRes.status).toBe(201);
    expect(onboardRes.body.data.passwordSetupSent).toBe(true);
    const driverId = onboardRes.body.data.driver.id as string;
    expect(
      emailService.sent.some((m) => m.to === 'ravi@ops.local' && m.text.includes('reset-password'))
    ).toBe(true);

    // Duplicate email cannot be hijacked via onboard
    const dupEmail = await request(app)
      .post('/api/v1/drivers/onboard')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        firstName: 'Fake',
        email: 'owner@ops.local',
        phone: '+91 9876500222',
        hubId: hub1.id,
      });
    expect(dupEmail.status).toBe(409);

    // Onboard second driver WITH password in Hub 2 for self-service & scope tests
    const drv2Res = await request(app)
      .post('/api/v1/drivers/onboard')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        firstName: 'Meera',
        email: 'meera@ops.local',
        phone: '+91 9876500333',
        password: 'DriverPassword123!',
        hubId: hub2.id,
        isVerified: false,
      });
    expect(drv2Res.status).toBe(201);
    const driver2Id = drv2Res.body.data.driver.id as string;

    const drv2Login = await request(app).post('/api/v1/auth/login').send({
      email: 'meera@ops.local',
      password: 'DriverPassword123!',
    });
    expect(drv2Login.status).toBe(200);
    const drv2Token = drv2Login.body.data.accessToken as string;

    // Unverified driver cannot go AVAILABLE
    const blockedAvail = await request(app)
      .patch('/api/v1/drivers/me/availability')
      .set('Authorization', `Bearer ${drv2Token}`)
      .send({ availabilityStatus: 'AVAILABLE' });
    expect(blockedAvail.status).toBe(403);

    // Verify driver2 -> now can toggle AVAILABLE
    await request(app)
      .patch(`/api/v1/drivers/${driver2Id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ isVerified: true })
      .expect(200);

    const okAvail = await request(app)
      .patch('/api/v1/drivers/me/availability')
      .set('Authorization', `Bearer ${drv2Token}`)
      .send({ availabilityStatus: 'AVAILABLE' });
    expect(okAvail.status).toBe(200);
    expect(okAvail.body.data.availabilityStatus).toBe('AVAILABLE');

    // Suspend driver2 -> forces OFFLINE & immediately blocks tenantContext
    const suspendRes = await request(app)
      .patch(`/api/v1/drivers/${driver2Id}/membership-status`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ status: 'SUSPENDED', reason: 'License expired' });
    expect(suspendRes.status).toBe(200);
    expect(suspendRes.body.data.availabilityStatus).toBe('OFFLINE');
    expect(suspendRes.body.data.membershipStatus).toBe('SUSPENDED');

    const afterSuspend = await request(app)
      .get('/api/v1/drivers/me')
      .set('Authorization', `Bearer ${drv2Token}`);
    expect(afterSuspend.status).toBe(403);
    expect(afterSuspend.body.error.code).toBe(ERROR_CODES.TENANT_MEMBERSHIP_INACTIVE);

    // Reactivate driver2 -> access restored
    await request(app)
      .patch(`/api/v1/drivers/${driver2Id}/membership-status`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ status: 'ACTIVE' })
      .expect(200);
    await request(app)
      .get('/api/v1/drivers/me')
      .set('Authorization', `Bearer ${drv2Token}`)
      .expect(200);

    // Invite HUB_MANAGER assigned ONLY to Hub 1
    const inviteRes = await request(app)
      .post('/api/v1/organizations/members/invite')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Hub One Manager',
        email: 'hm1@ops.local',
        role: 'HUB_MANAGER',
        hubIds: [hub1.id],
      });
    expect(inviteRes.status).toBe(201);
    const inviteMail = emailService.sent.find((m) => m.to === 'hm1@ops.local')!;
    const inviteToken = decodeURIComponent(/token=([A-Za-z0-9\-_]+)/.exec(inviteMail.text)![1]!);

    const hmReg = await request(app).post('/api/v1/auth/register').send({
      firstName: 'Hub',
      lastName: 'Mgr',
      email: 'hm1@ops.local',
      phone: '+91 9876500444',
      password: 'ManagerPassword123!',
      accountType: 'CUSTOMER',
    });
    const hmTempToken = hmReg.body.data.accessToken as string;
    await request(app)
      .post('/api/v1/organizations/invitations/accept')
      .set('Authorization', `Bearer ${hmTempToken}`)
      .send({ token: inviteToken })
      .expect(200);
    const hmLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'hm1@ops.local',
      password: 'ManagerPassword123!',
    });
    const hmToken = hmLogin.body.data.accessToken as string;

    // Hub manager sees only Hub 1 and Driver 1
    const hmHubs = await request(app)
      .get('/api/v1/hubs')
      .set('Authorization', `Bearer ${hmToken}`);
    expect(hmHubs.status).toBe(200);
    expect(hmHubs.body.data).toHaveLength(1);
    expect(hmHubs.body.data[0].id).toBe(hub1.id);

    const hmDeniedHub2 = await request(app)
      .get(`/api/v1/hubs/${hub2.id}`)
      .set('Authorization', `Bearer ${hmToken}`);
    expect(hmDeniedHub2.status).toBe(403);
    expect(hmDeniedHub2.body.error.code).toBe(ERROR_CODES.HUB_SCOPE_DENIED);

    const hmDrivers = await request(app)
      .get('/api/v1/drivers')
      .set('Authorization', `Bearer ${hmToken}`);
    expect(hmDrivers.status).toBe(200);
    expect(hmDrivers.body.data).toHaveLength(1);
    expect(hmDrivers.body.data[0].id).toBe(driverId);

    // Owner revokes HUB_MANAGER membership via DELETE /organizations/members/:id
    const hmMembership = Array.from(stores.memberships.values()).find(
      (m) => m.organizationId === owner.orgId && m.role === 'HUB_MANAGER'
    )!;
    const revokeRes = await request(app)
      .delete(`/api/v1/organizations/members/${hmMembership.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(revokeRes.status).toBe(200);
    expect(revokeRes.body.data.status).toBe('REVOKED');

    const hmAfterRevoke = await request(app)
      .get('/api/v1/hubs')
      .set('Authorization', `Bearer ${hmToken}`);
    expect(hmAfterRevoke.status).toBe(403);

    // Invalid duplicate-vertex zone rejected cleanly with 400 (not 500)
    const badZoneRes = await request(app)
      .post('/api/v1/zones')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        hubId: hub1.id,
        name: 'Bad Duplicate Zone',
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [77.618343, 13.066241],
              [77.489464, 13.034146],
              [77.618343, 13.066241],
              [77.645591, 12.974338],
              [77.618343, 13.066241],
            ],
          ],
        },
        baseFeeMinor: 4000,
        perKmFeeMinor: 1200,
        slaMinutes: 45,
      });
    expect(badZoneRes.status).toBe(400);

    // Deleting a driver with active delivery is blocked (409)
    const d2Record = stores.drivers.get(driver2Id)!;
    d2Record.activeDeliveryCount = 1;
    const blockedDelete = await request(app)
      .delete(`/api/v1/drivers/${driver2Id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(blockedDelete.status).toBe(409);

    // Clearing active deliveries allows clean driver removal + membership revoke
    d2Record.activeDeliveryCount = 0;
    const deletedRes = await request(app)
      .delete(`/api/v1/drivers/${driver2Id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(deletedRes.status).toBe(200);
    expect(deletedRes.body.data.deleted).toBe(true);
    expect(deletedRes.body.data.membershipRevoked).toBe(true);
    expect(stores.drivers.has(driver2Id)).toBe(false);

    const drv2AfterDelete = await request(app)
      .get('/api/v1/drivers/me')
      .set('Authorization', `Bearer ${drv2Token}`);
    expect(drv2AfterDelete.status).toBe(403);
  });
});
