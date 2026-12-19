import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { ERROR_CODES } from '@dispatchos/shared';
import { pingMongo } from './config/database.js';
import type { AppEnv } from './config/env.js';
import { createHttpLogger } from './config/logger.js';
import { pingRedis } from './config/redis.js';
import {
  createErrorHandler,
  notFoundHandler,
} from './middleware/errorHandler.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import {
  createHealthRouter,
  type ReadinessChecks,
} from './routes/health.routes.js';
import { AppError } from './utils/AppError.js';

export interface CreateAppOptions {
  env: AppEnv;
  logger: Logger;
  readinessChecks?: ReadinessChecks;
  configureTestRoutes?: (app: Express) => void;
}

export function createApp(options: CreateAppOptions): Express {
  const { env, logger } = options;
  const app = express();

  app.disable('x-powered-by');

  app.use(requestIdMiddleware);
  app.use(createHttpLogger(logger));
  app.use(helmet());

  app.use(
    cors({
      origin: (origin, callback) => {
        // Non-browser clients (curl, supertest, server-to-server) have no Origin header
        if (!origin) {
          callback(null, true);
          return;
        }
        if (env.CORS_ORIGINS.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(
          new AppError({
            code: ERROR_CODES.FORBIDDEN_INSUFFICIENT_PERMISSION,
            statusCode: 403,
            message: `Origin "${origin}" is not allowed by CORS policy`,
          })
        );
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'x-request-id',
        'x-api-key',
        'idempotency-key',
        'x-dispatchos-csrf',
      ],
    })
  );

  app.use(express.json({ limit: '1mb' }));

  const readinessChecks: ReadinessChecks = options.readinessChecks ?? {
    checkMongo: pingMongo,
    checkRedis: () => pingRedis(env.REDIS_URL),
  };

  app.use('/api/v1', createHealthRouter({ env, readinessChecks }));

  if (options.configureTestRoutes) {
    options.configureTestRoutes(app);
  }

  app.use(notFoundHandler);
  app.use(
    createErrorHandler({
      logger,
      isProduction: env.NODE_ENV === 'production',
    })
  );

  return app;
}
