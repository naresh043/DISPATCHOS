import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  DELIVERY_STATUSES,
  ERROR_CODES,
  InvalidStateTransitionError,
  apiErrorResponseSchema,
  createApiResponseSchema,
} from '@dispatchos/shared';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/core/config/env.js';
import { createLogger } from '../src/core/config/logger.js';
import { AppError } from '../src/core/utils/AppError.js';

const testEnv = parseEnv({
  NODE_ENV: 'test',
  PORT: '4000',
  LOG_LEVEL: 'silent',
  CORS_ORIGINS: 'http://localhost:5173',
  MONGODB_URI: 'mongodb://localhost:27017/dispatchos_test',
  REDIS_URL: 'redis://localhost:6379',
  JWT_ACCESS_SECRET: 'test_access_secret_at_least_32_characters_long',
  JWT_REFRESH_SECRET: 'test_refresh_secret_at_least_32_characters_long',
  OTP_ENCRYPTION_KEY: 'test_otp_encryption_key_32_characters_long',
  PAYMENT_WEBHOOK_SECRET: 'test_webhook_secret_32_chars',
});

const logger = createLogger(testEnv);

describe('Phase 1.3 — Express Backend Foundation', () => {
  it('validates environment configuration and rejects unsafe secrets or wildcard CORS', () => {
    expect(testEnv.CORS_ORIGINS).toEqual(['http://localhost:5173']);

    expect(() =>
      parseEnv({
        JWT_ACCESS_SECRET: 'too_short',
        JWT_REFRESH_SECRET: 'test_refresh_secret_at_least_32_characters_long',
        OTP_ENCRYPTION_KEY: 'test_otp_encryption_key_32_characters_long',
        PAYMENT_WEBHOOK_SECRET: 'test_webhook_secret_32_chars',
      })
    ).toThrow();

    expect(() =>
      parseEnv({
        CORS_ORIGINS: '*',
        JWT_ACCESS_SECRET: 'test_access_secret_at_least_32_characters_long',
        JWT_REFRESH_SECRET: 'test_refresh_secret_at_least_32_characters_long',
        OTP_ENCRYPTION_KEY: 'test_otp_encryption_key_32_characters_long',
        PAYMENT_WEBHOOK_SECRET: 'test_webhook_secret_32_chars',
      })
    ).toThrow();
  });

  it('serves GET /api/v1/health with envelope, Helmet headers, and x-request-id propagation', async () => {
    const app = createApp({
      env: testEnv,
      logger,
      readinessChecks: {
        checkMongo: async () => ({ ok: true, latencyMs: 1 }),
        checkRedis: async () => ({ ok: true, latencyMs: 1 }),
      },
    });

    const resAuto = await request(app).get('/api/v1/health');
    expect(resAuto.status).toBe(200);
    expect(resAuto.headers['x-powered-by']).toBeUndefined();
    expect(resAuto.headers['x-content-type-options']).toBe('nosniff');
    expect(typeof resAuto.headers['x-request-id']).toBe('string');

    const healthEnvelope = createApiResponseSchema(
      z.object({
        status: z.literal('ok'),
        service: z.literal('@dispatchos/api'),
        environment: z.literal('test'),
        uptimeSeconds: z.number(),
        timestamp: z.string().datetime(),
      })
    );
    expect(healthEnvelope.safeParse(resAuto.body).success).toBe(true);

    const resCustomId = await request(app)
      .get('/api/v1/health')
      .set('x-request-id', 'trace-abc-123');
    expect(resCustomId.status).toBe(200);
    expect(resCustomId.headers['x-request-id']).toBe('trace-abc-123');
    expect(resCustomId.body.meta.requestId).toBe('trace-abc-123');
  });

  it('reports 200 on /api/v1/ready with Redis disabled, enforces Redis when enabled, and 503 when Mongo degraded', async () => {
    const redisFreeApp = createApp({
      env: testEnv, // REDIS_ENABLED defaults to false
      logger,
      readinessChecks: {
        checkMongo: async () => ({ ok: true, latencyMs: 2 }),
      },
    });
    const freeOkRes = await request(redisFreeApp).get('/api/v1/ready');
    expect(freeOkRes.status).toBe(200);
    expect(freeOkRes.body.success).toBe(true);
    expect(freeOkRes.body.data.status).toBe('ready');
    expect(freeOkRes.body.data.dependencies.redis.mode).toBe('disabled');

    const redisEnabledEnv = parseEnv({
      NODE_ENV: 'test',
      PORT: '4000',
      LOG_LEVEL: 'silent',
      CORS_ORIGINS: 'http://localhost:5173',
      REDIS_ENABLED: 'true',
      REDIS_URL: 'redis://localhost:6379',
      JWT_ACCESS_SECRET: 'test_access_secret_at_least_32_characters_long',
      JWT_REFRESH_SECRET: 'test_refresh_secret_at_least_32_characters_long',
      OTP_ENCRYPTION_KEY: 'test_otp_encryption_key_32_characters_long',
      PAYMENT_WEBHOOK_SECRET: 'test_webhook_secret_32_chars',
    });
    const redisDownApp = createApp({
      env: redisEnabledEnv,
      logger,
      readinessChecks: {
        checkMongo: async () => ({ ok: true, latencyMs: 1 }),
        checkRedis: async () => ({ ok: false, latencyMs: 3, error: 'Redis down' }),
      },
    });
    const redisFailRes = await request(redisDownApp).get('/api/v1/ready');
    expect(redisFailRes.status).toBe(503);

    const degradedApp = createApp({
      env: testEnv,
      logger,
      readinessChecks: {
        checkMongo: async () => ({ ok: false, latencyMs: 5, error: 'Connection refused' }),
      },
    });
    const failRes = await request(degradedApp).get('/api/v1/ready');
    expect(failRes.status).toBe(503);
    expect(apiErrorResponseSchema.safeParse(failRes.body).success).toBe(true);
    expect(failRes.body.error.code).toBe(ERROR_CODES.SERVICE_UNAVAILABLE);
  });

  it('returns standardized 404 JSON error and formats AppError, ZodError, and InvalidStateTransitionError', async () => {
    const app = createApp({
      env: testEnv,
      logger,
      readinessChecks: {
        checkMongo: async () => ({ ok: true, latencyMs: 1 }),
        checkRedis: async () => ({ ok: true, latencyMs: 1 }),
      },
      configureTestRoutes: (instance) => {
        instance.get('/test/app-error', () => {
          throw new AppError({
            code: ERROR_CODES.TENANT_CROSS_ACCESS_DENIED,
            message: 'Tenant mismatch',
          });
        });
        instance.get('/test/zod-error', () => {
          z.object({ count: z.number().int() }).parse({ count: 'bad' });
        });
        instance.get('/test/transition-error', () => {
          throw new InvalidStateTransitionError(
            'Delivery',
            DELIVERY_STATUSES.DELIVERED,
            DELIVERY_STATUSES.QUEUED
          );
        });
      },
    });

    const notFound = await request(app).get('/api/v1/does-not-exist');
    expect(notFound.status).toBe(404);
    expect(apiErrorResponseSchema.safeParse(notFound.body).success).toBe(true);
    expect(notFound.body.error.code).toBe(ERROR_CODES.RESOURCE_NOT_FOUND);

    const appErr = await request(app).get('/test/app-error');
    expect(appErr.status).toBe(403);
    expect(appErr.body.error.code).toBe(ERROR_CODES.TENANT_CROSS_ACCESS_DENIED);

    const zodErr = await request(app).get('/test/zod-error');
    expect(zodErr.status).toBe(400);
    expect(zodErr.body.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
    expect(Array.isArray(zodErr.body.error.details)).toBe(true);

    const transErr = await request(app).get('/test/transition-error');
    expect(transErr.status).toBe(409);
    expect(transErr.body.error.code).toBe(ERROR_CODES.INVALID_STATE_TRANSITION);
  });

  it('enforces CORS allowlist with credentials and rejects disallowed origins', async () => {
    const app = createApp({
      env: testEnv,
      logger,
      readinessChecks: {
        checkMongo: async () => ({ ok: true, latencyMs: 1 }),
        checkRedis: async () => ({ ok: true, latencyMs: 1 }),
      },
    });

    const allowedRes = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:5173');
    expect(allowedRes.status).toBe(200);
    expect(allowedRes.headers['access-control-allow-origin']).toBe(
      'http://localhost:5173'
    );
    expect(allowedRes.headers['access-control-allow-credentials']).toBe('true');

    const blockedRes = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'https://evil.example.com');
    expect(blockedRes.status).toBe(403);
    expect(blockedRes.body.success).toBe(false);
  });
});
