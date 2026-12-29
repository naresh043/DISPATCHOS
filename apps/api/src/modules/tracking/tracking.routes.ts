import { Router, type RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import {
  PERMISSIONS,
  locationPingSchema,
  type Permission,
} from '@dispatchos/shared';
import { validateBody } from '../../core/middleware/validate.js';
import { sendSuccess } from '../../core/utils/response.js';
import type { TrackingService } from './tracking.service.js';

export function createTrackingRouter(deps: {
  trackingService: TrackingService;
  requireAuth: RequestHandler;
  tenantContext: RequestHandler;
  requirePermission: (
    permission: Permission,
    opts?: { scope?: 'tenant' | 'global' }
  ) => RequestHandler;
}): Router {
  const router = Router();
  router.use(deps.requireAuth, deps.tenantContext);

  const gpsRateLimiter = rateLimit({
    windowMs: 60_000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message: 'GPS ping rate limit exceeded',
      error: { code: 'RATE_LIMIT_EXCEEDED' },
    },
  });

  router.post(
    '/location',
    gpsRateLimiter,
    deps.requirePermission(PERMISSIONS.TRACKING_LOCATION_WRITE),
    validateBody(locationPingSchema),
    async (req, res, next) => {
      try {
        const result = await deps.trackingService.ingestLocationPingByUser({
          organizationId: req.tenant!.organizationId,
          userId: req.auth!.userId,
          input: req.body,
        });
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Location ping ingested',
          data: result,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/deliveries/:deliveryId',
    deps.requirePermission(PERMISSIONS.TRACKING_READ),
    async (req, res, next) => {
      try {
        const data = await deps.trackingService.getDeliveryTracking(
          req.tenant!,
          req.auth!.userId,
          String(req.params['deliveryId'] ?? '')
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Delivery tracking data retrieved',
          data,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

export function createPublicTrackingRouteEndpoint(
  trackingService: TrackingService
): Router {
  const router = Router();

  router.get('/:trackingToken/route', async (req, res, next) => {
    try {
      const data = await trackingService.getPublicTrackingRoute(
        String(req.params['trackingToken'] ?? '')
      );
      sendSuccess(req, res, {
        statusCode: 200,
        message: 'Public tracking route retrieved',
        data,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
