import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ERROR_CODES } from '@dispatchos/shared';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/core/config/env.js';
import { createLogger } from '../src/core/config/logger.js';
import { REFRESH_COOKIE_NAME } from '../src/core/utils/cookies.js';
import { sha256Hex } from '../src/core/utils/crypto.js';
import { TestEmailService, createTestRepositories } from './helpers/testRepositories.js';

function createTestEnv(overrides?: Record<string, string>) {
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
    ...overrides,
  });
}

function extractRefreshCookie(setCookieHeader: string[] | string | undefined): string {
  const list = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  const match = list.find((c) => c.startsWith(`${REFRESH_COOKIE_NAME}=`));
  if (!match) {
    throw new Error(`Missing ${REFRESH_COOKIE_NAME} cookie in Set-Cookie header`);
  }
  return match;
}

function cookiePair(setCookieValue: string): string {
  return setCookieValue.split(';')[0] ?? '';
}

function extractTokenFromEmail(text: string): string {
  const match = /token=([A-Za-z0-9\-_]+)/.exec(text);
  if (!match?.[1]) throw new Error('Reset/invite token not found in email text');
  return decodeURIComponent(match[1]);
}

describe('Phase 2 — Authentication, Refresh Token Security & CSRF', () => {
  it('rejects identical JWT access and refresh secrets in env validation', () => {
    expect(() =>
      createTestEnv({
        JWT_ACCESS_SECRET: 'same_secret_at_least_32_characters_long_1234',
        JWT_REFRESH_SECRET: 'same_secret_at_least_32_characters_long_1234',
      })
    ).toThrow();
  });

  it('registers Business Owner with org + FREE subscription, hashes password with Argon2id, blocks duplicate email & globalRole injection', async () => {
    const env = createTestEnv();
    const { repos, stores } = createTestRepositories();
    const emailService = new TestEmailService();
    const app = createApp({ env, logger: createLogger(env), repos, emailService });

    const injectionRes = await request(app).post('/api/v1/auth/register').send({
      firstName: 'Evil',
      email: 'evil@example.com',
      phone: '+91 9876543210',
      password: 'Password123!',
      globalRole: 'SUPER_ADMIN',
    });
    expect(injectionRes.status).toBe(400);
    expect(injectionRes.body.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);

    const regRes = await request(app).post('/api/v1/auth/register').send({
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ADA@ACME.COM',
      phone: '+91 9876543210',
      password: 'StrongPassword123!',
      accountType: 'BUSINESS_OWNER',
      organizationName: 'Acme Fleet',
      organizationSlug: 'acme-fleet',
    });
    expect(regRes.status).toBe(201);
    expect(regRes.body.data.session.user.email).toBe('ada@acme.com');
    expect(regRes.body.data.session.user.globalRole).toBe('USER');
    expect(regRes.body.data.session.user.passwordHash).toBeUndefined();
    expect(regRes.body.data.refreshToken).toBeUndefined();
    expect(regRes.body.data.session.tenantRole).toBe('BUSINESS_OWNER');

    const storedUser = Array.from(stores.users.values())[0]!;
    expect(storedUser.passwordHash.startsWith('$argon2id$')).toBe(true);
    expect(stores.subscriptions.size).toBe(1);
    expect(Array.from(stores.subscriptions.values())[0]?.planCode).toBe('FREE');

    const rawCookie = extractRefreshCookie(regRes.headers['set-cookie']);
    expect(rawCookie).toContain('HttpOnly');
    expect(rawCookie).toContain('Path=/api/v1/auth');
    expect(rawCookie).toContain('SameSite=Lax');

    const dupRes = await request(app).post('/api/v1/auth/register').send({
      firstName: 'Ada2',
      email: 'ada@acme.com',
      phone: '+91 9876543211',
      password: 'StrongPassword123!',
      accountType: 'CUSTOMER',
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe(ERROR_CODES.EMAIL_ALREADY_EXISTS);
  });

  it('enforces generic login error, CSRF protection, and full refresh token rotation/reuse/concurrency/logout/reset suite', async () => {
    const env = createTestEnv();
    const { repos, stores } = createTestRepositories();
    const emailService = new TestEmailService();
    const app = createApp({ env, logger: createLogger(env), repos, emailService });

    await request(app).post('/api/v1/auth/register').send({
      firstName: 'Owner',
      email: 'owner@acme.com',
      phone: '+91 9876543210',
      password: 'StrongPassword123!',
      accountType: 'BUSINESS_OWNER',
      organizationName: 'Acme Ops',
      organizationSlug: 'acme-ops',
    });

    // Generic error on unknown email and wrong password
    const unknownRes = await request(app).post('/api/v1/auth/login').send({
      email: 'nobody@acme.com',
      password: 'StrongPassword123!',
    });
    const wrongPwRes = await request(app).post('/api/v1/auth/login').send({
      email: 'owner@acme.com',
      password: 'WrongPassword!',
    });
    expect(unknownRes.status).toBe(401);
    expect(wrongPwRes.status).toBe(401);
    expect(unknownRes.body.message).toBe(wrongPwRes.body.message);

    // Session Family 1
    const login1 = await request(app).post('/api/v1/auth/login').send({
      email: 'owner@acme.com',
      password: 'StrongPassword123!',
    });
    expect(login1.status).toBe(200);
    const cookie1 = cookiePair(extractRefreshCookie(login1.headers['set-cookie']));

    // Session Family 2 (unrelated device)
    const login2 = await request(app).post('/api/v1/auth/login').send({
      email: 'owner@acme.com',
      password: 'StrongPassword123!',
    });
    const cookie2 = cookiePair(extractRefreshCookie(login2.headers['set-cookie']));

    // CSRF header missing or bad Origin rejected
    const noCsrf = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [cookie1]);
    expect(noCsrf.status).toBe(403);
    expect(noCsrf.body.error.code).toBe(ERROR_CODES.AUTH_CSRF_INVALID);

    const badOrigin = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [cookie1])
      .set('x-dispatchos-csrf', '1')
      .set('Origin', 'https://attacker.example.com');
    expect(badOrigin.status).toBe(403);

    // 1. Valid refresh rotates successfully
    const rotated = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [cookie1])
      .set('x-dispatchos-csrf', '1')
      .set('Origin', 'http://localhost:5173');
    expect(rotated.status).toBe(200);
    expect(rotated.body.data.refreshToken).toBeUndefined();
    const cookie1b = cookiePair(extractRefreshCookie(rotated.headers['set-cookie']));
    expect(cookie1b).not.toBe(cookie1);

    // 2 & 3. Replaying revoked cookie1 triggers AUTH_TOKEN_REUSE_DETECTED & revokes family 1 (including cookie1b!)
    const replay = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [cookie1])
      .set('x-dispatchos-csrf', '1');
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe(ERROR_CODES.AUTH_TOKEN_REUSE_DETECTED);

    const descendantAfterReuse = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [cookie1b])
      .set('x-dispatchos-csrf', '1');
    expect(descendantAfterReuse.status).toBe(401);
    expect(
      stores.auditLogs.some((l) => l.action === 'AUTH_TOKEN_REUSE')
    ).toBe(true);

    // 4. Family 2 (unrelated session) remains completely unaffected!
    const family2Refresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [cookie2])
      .set('x-dispatchos-csrf', '1');
    expect(family2Refresh.status).toBe(200);
    const cookie2b = cookiePair(
      extractRefreshCookie(family2Refresh.headers['set-cookie'])
    );

    // 8. Concurrent refresh requests with cookie2b never produce two valid descendants
    const [raceA, raceB] = await Promise.all([
      request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', [cookie2b])
        .set('x-dispatchos-csrf', '1'),
      request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', [cookie2b])
        .set('x-dispatchos-csrf', '1'),
    ]);
    const statuses = [raceA.status, raceB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 401]);

    // 5. Expired refresh token is rejected
    const expiredRaw = 'expired_opaque_refresh_token_value_123456789';
    const userId = Array.from(stores.users.keys())[0]!;
    await repos.refreshTokens.create({
      userId,
      tokenHash: sha256Hex(expiredRaw),
      familyId: 'fam-expired',
      replacedByTokenHash: null,
      expiresAt: new Date(Date.now() - 60_000),
      revokedAt: null,
      userAgent: 'test',
      ipAddress: '127.0.0.1',
    });
    const expRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`${REFRESH_COOKIE_NAME}=${expiredRaw}`])
      .set('x-dispatchos-csrf', '1');
    expect(expRes.status).toBe(401);
    expect(expRes.body.error.code).toBe(ERROR_CODES.AUTH_TOKEN_EXPIRED);

    // 6. Logout revokes current family
    const login3 = await request(app).post('/api/v1/auth/login').send({
      email: 'owner@acme.com',
      password: 'StrongPassword123!',
    });
    const cookie3 = cookiePair(extractRefreshCookie(login3.headers['set-cookie']));
    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', [cookie3])
      .set('x-dispatchos-csrf', '1');
    expect(logoutRes.status).toBe(200);
    const afterLogout = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [cookie3])
      .set('x-dispatchos-csrf', '1');
    expect(afterLogout.status).toBe(401);

    // 7. Logout-all revokes all active families
    const login4 = await request(app).post('/api/v1/auth/login').send({
      email: 'owner@acme.com',
      password: 'StrongPassword123!',
    });
    const token4 = login4.body.data.accessToken as string;
    const cookie4 = cookiePair(extractRefreshCookie(login4.headers['set-cookie']));
    const login5 = await request(app).post('/api/v1/auth/login').send({
      email: 'owner@acme.com',
      password: 'StrongPassword123!',
    });
    const cookie5 = cookiePair(extractRefreshCookie(login5.headers['set-cookie']));
    const logoutAllRes = await request(app)
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${token4}`);
    expect(logoutAllRes.status).toBe(200);
    expect(
      (
        await request(app)
          .post('/api/v1/auth/refresh')
          .set('Cookie', [cookie4])
          .set('x-dispatchos-csrf', '1')
      ).status
    ).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/v1/auth/refresh')
          .set('Cookie', [cookie5])
          .set('x-dispatchos-csrf', '1')
      ).status
    ).toBe(401);

    // 9. Password reset invalidates existing sessions & sends email through EmailService
    const login6 = await request(app).post('/api/v1/auth/login').send({
      email: 'owner@acme.com',
      password: 'StrongPassword123!',
    });
    const cookie6 = cookiePair(extractRefreshCookie(login6.headers['set-cookie']));

    const forgotRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'owner@acme.com' });
    expect(forgotRes.status).toBe(200);
    expect(emailService.sent.length).toBeGreaterThanOrEqual(1);
    const resetToken = extractTokenFromEmail(
      emailService.sent[emailService.sent.length - 1]!.text
    );

    const resetRes = await request(app).post('/api/v1/auth/reset-password').send({
      token: resetToken,
      newPassword: 'BrandNewPassword456!',
    });
    expect(resetRes.status).toBe(200);

    // Prior refresh token revoked
    const afterResetRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [cookie6])
      .set('x-dispatchos-csrf', '1');
    expect(afterResetRefresh.status).toBe(401);

    // Old password fails; new password succeeds
    expect(
      (
        await request(app).post('/api/v1/auth/login').send({
          email: 'owner@acme.com',
          password: 'StrongPassword123!',
        })
      ).status
    ).toBe(401);
    expect(
      (
        await request(app).post('/api/v1/auth/login').send({
          email: 'owner@acme.com',
          password: 'BrandNewPassword456!',
        })
      ).status
    ).toBe(200);
  });

  it('sets Secure flag on refresh cookie in production mode', async () => {
    const prodEnv = createTestEnv({
      NODE_ENV: 'production',
      COOKIE_SECURE: 'true',
    });
    const { repos } = createTestRepositories();
    const app = createApp({
      env: prodEnv,
      logger: createLogger(prodEnv),
      repos,
      emailService: new TestEmailService(),
    });

    const reg = await request(app).post('/api/v1/auth/register').send({
      firstName: 'Prod',
      email: 'prod@acme.com',
      phone: '+91 9876543210',
      password: 'StrongPassword123!',
      accountType: 'CUSTOMER',
    });
    const cookie = extractRefreshCookie(reg.headers['set-cookie']);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('Path=/api/v1/auth');
  });
});
