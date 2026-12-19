import { Router } from 'express';
import { ERROR_CODES, getHttpStatusForErrorCode } from '@dispatchos/shared';
import type { DependencyHealth } from '../config/database.js';
import type { AppEnv } from '../config/env.js';
import { sendError, sendSuccess } from '../utils/response.js';

export interface ReadinessChecks {
  checkMongo: () => Promise<DependencyHealth>;
  checkRedis: () => Promise<DependencyHealth>;
}

export function createHealthRouter(options: {
  env: Pick<AppEnv, 'NODE_ENV'>;
  readinessChecks: ReadinessChecks;
}): Router {
  const router = Router();

  router.get('/health', (req, res) => {
    sendSuccess(req, res, {
      statusCode: 200,
      message: 'DispatchOS API is healthy',
      data: {
        status: 'ok',
        service: '@dispatchos/api',
        environment: options.env.NODE_ENV,
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      },
    });
  });

  router.get('/ready', async (req, res, next) => {
    try {
      const [mongo, redis] = await Promise.all([
        options.readinessChecks.checkMongo(),
        options.readinessChecks.checkRedis(),
      ]);

      if (mongo.ok && redis.ok) {
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'DispatchOS API dependencies are ready',
          data: {
            status: 'ready',
            dependencies: { mongo, redis },
          },
        });
        return;
      }

      sendError(req, res, {
        statusCode: getHttpStatusForErrorCode(ERROR_CODES.SERVICE_UNAVAILABLE),
        message: 'One or more required dependencies are unavailable',
        error: {
          code: ERROR_CODES.SERVICE_UNAVAILABLE,
          details: { mongo, redis },
        },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
