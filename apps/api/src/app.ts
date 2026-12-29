import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { ERROR_CODES, PERMISSIONS } from '@dispatchos/shared';
import {
  createEmailService,
  type EmailService,
} from './adapters/email/emailService.js';
import {
  NominatimGeocodingAdapter,
  type GeocodingAdapter,
} from './adapters/geocoding/geocodingAdapter.js';
import {
  InMemoryCacheStore,
  InProcessLock,
  type CacheStore,
  type DistributedLock,
} from './adapters/infra/index.js';
import {
  OsrmRoutingAdapter,
  type RoutingAdapter,
} from './adapters/routing/routingAdapter.js';
import { pingMongo } from './config/database.js';
import type { AppEnv } from './config/env.js';
import { createHttpLogger } from './config/logger.js';
import { pingRedis } from './config/redis.js';
import { createAuthMiddleware } from './middleware/auth.js';
import {
  createErrorHandler,
  notFoundHandler,
} from './middleware/errorHandler.js';
import { createAuthRateLimiter } from './middleware/rateLimiter.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { AuthService } from './modules/auth/auth.service.js';
import {
  createApiKeysRouter,
  createDeliveriesRouter,
  createGeocodeRouter,
  createIntegrationsRouter,
  createPublicTrackingRouter,
} from './modules/deliveries/delivery.routes.js';
import { DeliveryService } from './modules/deliveries/delivery.service.js';
import { createDispatchRouter } from './modules/dispatch/dispatch.routes.js';
import { DispatchService } from './modules/dispatch/dispatch.service.js';
import {
  createDriversRouter,
  createHubsRouter,
  createVehiclesRouter,
  createZonesRouter,
} from './modules/fleet/fleet.routes.js';
import { FleetService } from './modules/fleet/fleet.service.js';
import { createOrganizationRouter } from './modules/organizations/organization.routes.js';
import { OrganizationService } from './modules/organizations/organization.service.js';
import { createPlatformRouter } from './modules/platform/platform.routes.js';
import { PlatformService } from './modules/platform/platform.service.js';
import type { Phase2Repositories } from './repositories/types.js';
import {
  createHealthRouter,
  type ReadinessChecks,
} from './routes/health.routes.js';
import { AppError } from './utils/AppError.js';

export interface CreateAppOptions {
  env: AppEnv;
  logger: Logger;
  readinessChecks?: ReadinessChecks;
  repos?: Phase2Repositories;
  emailService?: EmailService;
  cacheStore?: CacheStore;
  distributedLock?: DistributedLock;
  routingAdapter?: RoutingAdapter;
  geocodingAdapter?: GeocodingAdapter;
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

  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));

  const readinessChecks: ReadinessChecks = options.readinessChecks ?? {
    checkMongo: pingMongo,
    checkRedis: () => pingRedis(env.REDIS_URL),
  };

  app.use('/api/v1', createHealthRouter({ env, readinessChecks }));

  if (options.repos) {
    const emailService = options.emailService ?? createEmailService(env, logger);
    const authMiddleware = createAuthMiddleware({ env, repos: options.repos });
    const authRateLimiter = createAuthRateLimiter(env);

    const authService = new AuthService({
      env,
      repos: options.repos,
      emailService,
    });
    const organizationService = new OrganizationService({
      env,
      repos: options.repos,
      emailService,
    });
    const platformService = new PlatformService(options.repos);
    const cacheStore = options.cacheStore ?? new InMemoryCacheStore();
    const distributedLock = options.distributedLock ?? new InProcessLock();
    const dispatchService = new DispatchService({
      repos: options.repos,
      lock: distributedLock,
    });
    const routingAdapter =
      options.routingAdapter ??
      new OsrmRoutingAdapter({ baseUrl: env.OSRM_BASE_URL, cache: cacheStore });
    const geocodingAdapter =
      options.geocodingAdapter ??
      new NominatimGeocodingAdapter({
        baseUrl: env.NOMINATIM_BASE_URL,
        userAgent: env.NOMINATIM_USER_AGENT,
        cache: cacheStore,
      });
    const deliveryService = new DeliveryService({
      env,
      repos: options.repos,
      routing: routingAdapter,
    });
    const fleetService = new FleetService({
      env,
      repos: options.repos,
      emailService,
    });
    const fleetDeps = {
      fleetService,
      requireAuth: authMiddleware.requireAuth,
      tenantContext: authMiddleware.tenantContext,
      requirePermission: authMiddleware.requirePermission,
    };

    app.use(
      '/api/v1/auth',
      createAuthRouter({
        env,
        authService,
        requireAuth: authMiddleware.requireAuth,
        authRateLimiter,
      })
    );
    app.use(
      '/api/v1/organizations/api-keys',
      createApiKeysRouter({
        deliveryService,
        requireAuth: authMiddleware.requireAuth,
        tenantContext: authMiddleware.tenantContext,
        requirePermission: authMiddleware.requirePermission,
      })
    );
    app.use(
      '/api/v1/organizations',
      createOrganizationRouter({
        organizationService,
        requireAuth: authMiddleware.requireAuth,
        tenantContext: authMiddleware.tenantContext,
        requirePermission: authMiddleware.requirePermission,
      })
    );
    app.use(
      '/api/v1/platform',
      createPlatformRouter({
        platformService,
        requireAuth: authMiddleware.requireAuth,
        requireGlobalRole: authMiddleware.requireGlobalRole,
        requirePermission: authMiddleware.requirePermission,
      })
    );
    app.use('/api/v1/hubs', createHubsRouter(fleetDeps));
    app.use('/api/v1/zones', createZonesRouter(fleetDeps));
    app.use('/api/v1/vehicles', createVehiclesRouter(fleetDeps));
    app.use('/api/v1/drivers', createDriversRouter(fleetDeps));
    app.use(
      '/api/v1/deliveries',
      createDeliveriesRouter({
        deliveryService,
        geocoding: geocodingAdapter,
        requireAuth: authMiddleware.requireAuth,
        tenantContext: authMiddleware.tenantContext,
        requirePermission: authMiddleware.requirePermission,
      })
    );
    app.use('/api/v1/track', createPublicTrackingRouter(deliveryService));
    app.use('/api/v1/integrations', createIntegrationsRouter(deliveryService));
    app.use(
      '/api/v1/dispatch',
      createDispatchRouter({
        dispatchService,
        requireAuth: authMiddleware.requireAuth,
        tenantContext: authMiddleware.tenantContext,
        requirePermission: authMiddleware.requirePermission,
      })
    );
    app.get(
      '/api/v1/drivers/me/assignments',
      authMiddleware.requireAuth,
      authMiddleware.tenantContext,
      authMiddleware.requirePermission(PERMISSIONS.DRIVERS_SELF_MANAGE),
      async (req, res, next) => {
        try {
          const data = await dispatchService.getMyDriverAssignments(
            req.tenant!,
            req.auth!.user
          );
          res.status(200).json({
            success: true,
            message: 'Driver assignments retrieved',
            data,
            meta: { requestId: req.requestId },
          });
        } catch (err) {
          next(err);
        }
      }
    );
    app.use(
      '/api/v1/geocode',
      createGeocodeRouter({
        geocoding: geocodingAdapter,
        requireAuth: authMiddleware.requireAuth,
      })
    );
  }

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
