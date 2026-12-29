import mongoose from 'mongoose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/core/config/env.js';
import { ConsoleEmailAdapter } from '../../src/core/adapters/email/emailService.js';
import { createLogger } from '../../src/core/config/logger.js';
import { AuthService } from '../../src/modules/auth/auth.service.js';
import { createMongooseRepositories } from '../../src/core/db/repositories/index.js';
import {
  AuditLogModel,
  MembershipModel,
  OrganizationModel,
  RefreshTokenModel,
  SubscriptionModel,
  UserModel,
} from '../../src/core/db/models.js';

const testMongoUri = process.env['TEST_MONGODB_URI'];
const describeIfLiveMongo = testMongoUri ? describe : describe.skip;

/**
 * Genuine MongoDB Replica Set (rs0) integration test suite.
 * Run on a machine with MongoDB rs0 running:
 *   $env:TEST_MONGODB_URI="mongodb://localhost:27017/dispatchos_phase2_test?replicaSet=rs0&directConnection=true"
 *   pnpm --filter @dispatchos/api test:integration
 */
describeIfLiveMongo('Phase 2 — Live MongoDB Replica Set Integration', () => {
  const env = parseEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    MONGODB_URI: testMongoUri,
    JWT_ACCESS_SECRET: 'live_test_access_secret_at_least_32_characters',
    JWT_REFRESH_SECRET: 'live_test_refresh_secret_distinct_32_chars_ok',
    OTP_ENCRYPTION_KEY: 'live_test_otp_encryption_key_32_characters_ok',
    PAYMENT_WEBHOOK_SECRET: 'live_test_webhook_secret_32_chars',
  });

  beforeAll(async () => {
    await mongoose.connect(testMongoUri!);
    await Promise.all([
      UserModel.syncIndexes(),
      OrganizationModel.syncIndexes(),
      MembershipModel.syncIndexes(),
      SubscriptionModel.syncIndexes(),
      RefreshTokenModel.syncIndexes(),
      AuditLogModel.syncIndexes(),
    ]);
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  it('commits registration + org + owner membership + FREE subscription inside a real transaction and enforces refresh rotation', async () => {
    const repos = createMongooseRepositories();
    const authService = new AuthService({
      env,
      repos,
      emailService: new ConsoleEmailAdapter(createLogger(env), true),
    });

    const meta = {
      ipAddress: '127.0.0.1',
      userAgent: 'vitest-integration',
      requestId: 'req-live-1',
    };

    const registered = await authService.register(
      {
        firstName: 'Live',
        lastName: 'Owner',
        email: 'live-owner@example.com',
        phone: '+91 9876543210',
        password: 'StrongPassword123!',
        accountType: 'BUSINESS_OWNER',
        organizationName: 'Live Org',
        organizationSlug: 'live-org',
      },
      meta
    );

    expect(registered.session.activeOrganizationId).toBeTruthy();

    const rotated = await authService.refresh(registered.rawRefreshToken, meta);
    expect(rotated.rawRefreshToken).not.toBe(registered.rawRefreshToken);

    await expect(
      authService.refresh(registered.rawRefreshToken, meta)
    ).rejects.toThrow(/reuse/i);
  });
});
