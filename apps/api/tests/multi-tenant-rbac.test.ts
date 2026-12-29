import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ERROR_CODES, GLOBAL_ROLES, MEMBERSHIP_STATUSES, TENANT_ROLES } from '@dispatchos/shared';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/core/config/env.js';
import { createLogger } from '../src/core/config/logger.js';
import { hashPassword } from '../src/core/utils/crypto.js';
import { TestEmailService, createTestRepositories } from './helpers/testRepositories.js';

function createEnv() {
  return parseEnv({
    NODE_ENV: 'test',
    PORT: '4000',
    LOG_LEVEL: 'silent',
    CORS_ORIGINS: 'http://localhost:5173',
    JWT_ACCESS_SECRET: 'test_access_secret_at_least_32_characters_long',
    JWT_REFRESH_SECRET: 'test_refresh_secret_distinct_at_least_32_chars',
    OTP_ENCRYPTION_KEY: 'test_otp_encryption_key_32_characters_long',
    PAYMENT_WEBHOOK_SECRET: 'test_webhook_secret_32_chars',
    AUTH_RATE_LIMIT_MAX: '500',
  });
}

function extractInviteToken(text: string): string {
  const match = /token=([A-Za-z0-9\-_]+)/.exec(text);
  if (!match?.[1]) throw new Error('Invite token missing');
  return decodeURIComponent(match[1]);
}

describe('Phase 2 — Multi-Tenant Isolation, IDOR, RBAC & Super Admin', () => {
  it('enforces all 12 multi-tenant isolation, RBAC escalation, and platform security scenarios', async () => {
    const env = createEnv();
    const { repos, stores } = createTestRepositories();
    const emailService = new TestEmailService();
    const app = createApp({ env, logger: createLogger(env), repos, emailService });

    // Create Tenant A + Owner A
    const ownerA = await request(app).post('/api/v1/auth/register').send({
      firstName: 'Alice',
      email: 'alice@tenanta.com',
      phone: '+91 9000000001',
      password: 'PasswordA123!',
      accountType: 'BUSINESS_OWNER',
      organizationName: 'Tenant A Logistics',
      organizationSlug: 'tenant-a',
    });
    const tokenA = ownerA.body.data.accessToken as string;
    const orgAId = ownerA.body.data.session.activeOrganizationId as string;

    // Create Tenant B + Owner B
    const ownerB = await request(app).post('/api/v1/auth/register').send({
      firstName: 'Bob',
      email: 'bob@tenantb.com',
      phone: '+91 9000000002',
      password: 'PasswordB123!',
      accountType: 'BUSINESS_OWNER',
      organizationName: 'Tenant B Logistics',
      organizationSlug: 'tenant-b',
    });
    const tokenB = ownerB.body.data.accessToken as string;
    const orgBId = ownerB.body.data.session.activeOrganizationId as string;

    // Tenant B invites a dispatcher and accepts
    const invB = await request(app)
      .post('/api/v1/organizations/members/invite')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        name: 'Dana B',
        email: 'dana@tenantb.com',
        role: 'DISPATCHER',
      });
    expect(invB.status).toBe(201);
    const tenantBMemberId = invB.body.data.id as string;

    // 1. Tenant A reads Tenant A resources successfully
    const readA = await request(app)
      .get('/api/v1/organizations/current')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(readA.status).toBe(200);
    expect(readA.body.data.id).toBe(orgAId);

    // 2. Tenant A cannot read Tenant B org even if passing Tenant B organizationId in query
    const spoofRead = await request(app)
      .get(`/api/v1/organizations/current?organizationId=${orgBId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(spoofRead.status).toBe(200);
    expect(spoofRead.body.data.id).toBe(orgAId);
    expect(spoofRead.body.data.id).not.toBe(orgBId);

    // 3. Tenant A cannot update Tenant B settings (strict Zod blocks organizationId in body)
    const spoofUpdate = await request(app)
      .patch('/api/v1/organizations/current')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ organizationId: orgBId, name: 'Hacked B' });
    expect(spoofUpdate.status).toBe(400);
    expect(stores.organizations.get(orgBId)?.name).toBe('Tenant B Logistics');

    // 4. Tenant A cannot list Tenant B members (query organizationId ignored; returns only Tenant A)
    const membersA = await request(app)
      .get(`/api/v1/organizations/members?organizationId=${orgBId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(membersA.status).toBe(200);
    expect(
      membersA.body.data.every((m: { organizationId: string }) => m.organizationId === orgAId)
    ).toBe(true);

    // 5. Tenant A cannot mutate Tenant B membership role (strictly scoped -> 404)
    const crossMutate = await request(app)
      .patch(`/api/v1/organizations/members/${tenantBMemberId}/role`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ role: 'DISPATCHER', hubIds: [] });
    expect(crossMutate.status).toBe(404);

    // 6. Tenant A cannot access platform audit logs
    const auditDenied = await request(app)
      .get(`/api/v1/platform/audit-logs?organizationId=${orgBId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(auditDenied.status).toBe(403);
    expect(auditDenied.body.error.code).toBe(ERROR_CODES.FORBIDDEN_GLOBAL_ROLE_REQUIRED);

    // 7. Tenant A cannot switch to Tenant B without membership
    const switchDenied = await request(app)
      .post('/api/v1/auth/switch-org')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ organizationId: orgBId });
    expect(switchDenied.status).toBe(403);
    expect(switchDenied.body.error.code).toBe(ERROR_CODES.TENANT_CROSS_ACCESS_DENIED);

    // Invite multi-org user & verify email match before activation
    const invAdminA = await request(app)
      .post('/api/v1/organizations/members/invite')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Admin A',
        email: 'admin@tenanta.com',
        role: 'BUSINESS_ADMIN',
      });
    expect(invAdminA.status).toBe(201);
    const adminInviteToken = extractInviteToken(
      emailService.sent[emailService.sent.length - 1]!.text
    );

    // Wrong email cannot accept invitation
    const wrongAccept = await request(app)
      .post('/api/v1/organizations/invitations/accept')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ token: adminInviteToken });
    expect(wrongAccept.status).toBe(403);

    // Register admin@tenanta.com and accept invitation
    const adminReg = await request(app).post('/api/v1/auth/register').send({
      firstName: 'Admin',
      email: 'admin@tenanta.com',
      phone: '+91 9000000003',
      password: 'PasswordAdmin1!',
      accountType: 'CUSTOMER',
    });
    const adminTokenInitial = adminReg.body.data.accessToken as string;

    const acceptRes = await request(app)
      .post('/api/v1/organizations/invitations/accept')
      .set('Authorization', `Bearer ${adminTokenInitial}`)
      .send({ token: adminInviteToken });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.data.status).toBe('ACTIVE');

    const switchAdmin = await request(app)
      .post('/api/v1/auth/switch-org')
      .set('Authorization', `Bearer ${adminTokenInitial}`)
      .send({ organizationId: orgAId });
    expect(switchAdmin.status).toBe(200);
    const adminTokenA = switchAdmin.body.data.accessToken as string;

    // 12. BUSINESS_ADMIN cannot escalate role to BUSINESS_OWNER or BUSINESS_ADMIN
    const escalateInvite = await request(app)
      .post('/api/v1/organizations/members/invite')
      .set('Authorization', `Bearer ${adminTokenA}`)
      .send({
        name: 'Rogue Admin',
        email: 'rogue@tenanta.com',
        role: 'BUSINESS_ADMIN',
      });
    expect(escalateInvite.status).toBe(403);
    expect(escalateInvite.body.error.code).toBe(ERROR_CODES.FORBIDDEN_INSUFFICIENT_PERMISSION);

    // 11. Cannot assign SUPER_ADMIN via invite
    const superAdminInvite = await request(app)
      .post('/api/v1/organizations/members/invite')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Fake SA',
        email: 'sa@tenanta.com',
        role: 'SUPER_ADMIN',
      });
    expect(superAdminInvite.status).toBe(400);

    // 8. Suspended membership cannot access tenant resources
    const adminMembership = Array.from(stores.memberships.values()).find(
      (m) => m.organizationId === orgAId && m.role === TENANT_ROLES.BUSINESS_ADMIN
    )!;
    adminMembership.status = MEMBERSHIP_STATUSES.SUSPENDED;
    const suspendedRes = await request(app)
      .get('/api/v1/organizations/current')
      .set('Authorization', `Bearer ${adminTokenA}`);
    expect(suspendedRes.status).toBe(403);
    expect(suspendedRes.body.error.code).toBe(ERROR_CODES.TENANT_MEMBERSHIP_INACTIVE);

    // 9. Revoked membership cannot access tenant resources
    adminMembership.status = MEMBERSHIP_STATUSES.REVOKED;
    const revokedRes = await request(app)
      .get('/api/v1/organizations/current')
      .set('Authorization', `Bearer ${adminTokenA}`);
    expect(revokedRes.status).toBe(403);
    expect(revokedRes.body.error.code).toBe(ERROR_CODES.TENANT_MEMBERSHIP_INACTIVE);

    // 10. Normal tenant user cannot access /platform/organizations
    const platformDenied = await request(app)
      .get('/api/v1/platform/organizations')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(platformDenied.status).toBe(403);

    // Super Admin governs organizations (trusted globalRole only)
    const saHash = await hashPassword('SuperAdminPass123!');
    await repos.users.create({
      firstName: 'Platform',
      lastName: 'Admin',
      email: 'root@dispatchos.local',
      normalizedEmail: 'root@dispatchos.local',
      passwordHash: saHash,
      globalRole: GLOBAL_ROLES.SUPER_ADMIN,
      phoneNumber: '+91 9999999999',
      isEmailVerified: true,
      isActive: true,
    });
    const saLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'root@dispatchos.local',
      password: 'SuperAdminPass123!',
    });
    const saToken = saLogin.body.data.accessToken as string;

    const listOrgs = await request(app)
      .get('/api/v1/platform/organizations')
      .set('Authorization', `Bearer ${saToken}`);
    expect(listOrgs.status).toBe(200);
    expect(listOrgs.body.data.length).toBe(2);

    // Suspend Tenant B -> Tenant B blocked immediately
    const suspendB = await request(app)
      .patch(`/api/v1/platform/organizations/${orgBId}`)
      .set('Authorization', `Bearer ${saToken}`)
      .send({ status: 'SUSPENDED', reason: 'Policy violation review' });
    expect(suspendB.status).toBe(200);
    expect(suspendB.body.data.status).toBe('SUSPENDED');

    const tenantBBlocked = await request(app)
      .get('/api/v1/organizations/current')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(tenantBBlocked.status).toBe(403);
    expect(tenantBBlocked.body.error.code).toBe(ERROR_CODES.TENANT_ORG_SUSPENDED);

    const saAudit = await request(app)
      .get('/api/v1/platform/audit-logs?action=ORG_SUSPENDED')
      .set('Authorization', `Bearer ${saToken}`);
    expect(saAudit.status).toBe(200);
    expect(saAudit.body.data.length).toBe(1);
  });
});
