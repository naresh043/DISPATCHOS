import { Router, type Request, type RequestHandler } from 'express';
import {
  PERMISSIONS,
  cancelDeliverySchema,
  createApiKeySchema,
  createDeliverySchema,
  customerBookDeliverySchema,
  deliveryFilterQuerySchema,
  deliveryQuoteSchema,
  externalIntakeDeliverySchema,
  objectIdSchema,
  paginationQuerySchema,
  rateDeliverySchema,
  updateDeliveryStatusSchema,
  type DeliveryFilterQueryInput,
  type Permission,
} from '@dispatchos/shared';
import { z } from 'zod';
import type { GeocodingAdapter } from '../../core/adapters/geocoding/geocodingAdapter.js';
import { validateBody, validateQuery } from '../../core/middleware/validate.js';
import { sendSuccess } from '../../core/utils/response.js';
import type { RequestMeta } from '../auth/auth.service.js';
import type { DeliveryService } from './delivery.service.js';

const bulkCsvRequestSchema = z
  .object({
    csvText: z.string().min(10).max(500_000),
    hubId: objectIdSchema.optional(),
    mode: z.enum(['partial', 'atomic']).default('partial'),
  })
  .strict();

const geocodeSearchSchema = z.object({
  q: z.string().trim().min(3).max(160),
});

const geocodeReverseSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});

function getRequestMeta(req: Request): RequestMeta {
  return {
    ipAddress: req.ip ?? req.socket.remoteAddress ?? '',
    userAgent: (req.header('user-agent') ?? '').slice(0, 512),
    requestId: req.requestId,
  };
}

interface DeliveryRouterDeps {
  deliveryService: DeliveryService;
  geocoding: GeocodingAdapter;
  requireAuth: RequestHandler;
  tenantContext: RequestHandler;
  requirePermission: (
    permission: Permission,
    opts?: { scope?: 'tenant' | 'global' }
  ) => RequestHandler;
}

export function createDeliveriesRouter(deps: DeliveryRouterDeps): Router {
  const router = Router();

  // Public list of active tenant slugs for Customer Booking Portal
  router.get('/organizations/public', async (req, res, next) => {
    try {
      const items = await deps.deliveryService.listPublicOrganizations();
      sendSuccess(req, res, {
        statusCode: 200,
        message: 'Active delivery providers retrieved',
        data: items,
      });
    } catch (err) {
      next(err);
    }
  });

  // Customer Portal routes (requireAuth only; org selected via slug)
  router.get(
    '/customer/mine',
    deps.requireAuth,
    validateQuery(paginationQuerySchema),
    async (req, res, next) => {
      try {
        const query = req.query as unknown as { page: number; limit: number };
        const result = await deps.deliveryService.listMyCustomerOrders(
          req.auth!.user,
          query.page,
          query.limit
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Customer orders retrieved',
          data: result.items,
          meta: {
            page: query.page,
            limit: query.limit,
            total: result.total,
            totalPages: Math.ceil(result.total / query.limit),
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/customer/book',
    deps.requireAuth,
    validateBody(customerBookDeliverySchema),
    async (req, res, next) => {
      try {
        const order = await deps.deliveryService.bookCustomerDelivery(
          req.auth!.user,
          req.body
        );
        sendSuccess(req, res, {
          statusCode: 201,
          message: 'Delivery booked successfully',
          data: order,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/quote',
    deps.requireAuth,
    validateBody(deliveryQuoteSchema),
    async (req, res, next) => {
      try {
        const quote = await deps.deliveryService.getQuote(req.body, req.tenant);
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Delivery quote calculated',
          data: quote,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // Customer self-service cancel & rate (owner checked in service)
  router.post(
    '/:id/rate',
    deps.requireAuth,
    validateBody(rateDeliverySchema),
    async (req, res, next) => {
      try {
        const order = await deps.deliveryService.rateDelivery(
          req.auth!.user,
          String(req.params['id'] ?? ''),
          req.body
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Thank you for rating your delivery',
          data: order,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/customer/:id/cancel',
    deps.requireAuth,
    validateBody(cancelDeliverySchema),
    async (req, res, next) => {
      try {
        const delivery = await deps.deliveryService.cancelDelivery(
          undefined,
          req.auth!.user,
          String(req.params['id'] ?? ''),
          req.body
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Order cancelled successfully',
          data: delivery,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // Tenant-scoped Operations routes
  router.use(deps.requireAuth, deps.tenantContext);

  router.get(
    '/',
    deps.requirePermission(PERMISSIONS.DELIVERIES_READ),
    validateQuery(deliveryFilterQuerySchema),
    async (req, res, next) => {
      try {
        const query = req.query as unknown as DeliveryFilterQueryInput;
        const result = await deps.deliveryService.listDeliveries(
          req.tenant!,
          req.auth!.user,
          query
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Deliveries retrieved successfully',
          data: result.items,
          meta: {
            page: query.page,
            limit: query.limit,
            total: result.total,
            totalPages: Math.ceil(result.total / query.limit),
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/',
    deps.requirePermission(PERMISSIONS.DELIVERIES_CREATE),
    validateBody(createDeliverySchema),
    async (req, res, next) => {
      try {
        const delivery = await deps.deliveryService.createDashboardDelivery(
          req.tenant!,
          req.auth!.user,
          req.body
        );
        sendSuccess(req, res, {
          statusCode: 201,
          message: 'Delivery created and queued for dispatch',
          data: delivery,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/bulk-csv',
    deps.requirePermission(PERMISSIONS.DELIVERIES_CREATE),
    validateBody(bulkCsvRequestSchema),
    async (req, res, next) => {
      try {
        const result = await deps.deliveryService.bulkImportCsv(
          req.tenant!,
          req.auth!.user,
          req.body
        );
        sendSuccess(req, res, {
          statusCode: result.createdCount > 0 ? 201 : 200,
          message: `Processed ${result.totalRows} CSV row(s): ${result.createdCount} created, ${result.failedCount} failed`,
          data: result,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/:id',
    deps.requirePermission(PERMISSIONS.DELIVERIES_READ),
    async (req, res, next) => {
      try {
        const delivery = await deps.deliveryService.getDeliveryById(
          req.tenant!,
          req.auth!.user,
          String(req.params['id'] ?? '')
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Delivery retrieved successfully',
          data: delivery,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/status',
    deps.requirePermission(PERMISSIONS.DELIVERIES_STATUS_UPDATE),
    validateBody(updateDeliveryStatusSchema),
    async (req, res, next) => {
      try {
        const delivery = await deps.deliveryService.updateStatus(
          req.tenant!,
          req.auth!.user,
          String(req.params['id'] ?? ''),
          req.body
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Delivery status updated',
          data: delivery,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/cancel',
    deps.requirePermission(PERMISSIONS.DELIVERIES_CANCEL),
    validateBody(cancelDeliverySchema),
    async (req, res, next) => {
      try {
        const delivery = await deps.deliveryService.cancelDelivery(
          req.tenant!,
          req.auth!.user,
          String(req.params['id'] ?? ''),
          req.body
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Delivery cancelled successfully',
          data: delivery,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

export function createPublicTrackingRouter(deliveryService: DeliveryService): Router {
  const router = Router();
  router.get('/:trackingToken', async (req, res, next) => {
    try {
      const dto = await deliveryService.getPublicTracking(
        String(req.params['trackingToken'] ?? '')
      );
      sendSuccess(req, res, {
        statusCode: 200,
        message: 'Tracking snapshot retrieved',
        data: dto,
      });
    } catch (err) {
      next(err);
    }
  });
  return router;
}

export function createIntegrationsRouter(deliveryService: DeliveryService): Router {
  const router = Router();
  router.post(
    '/deliveries',
    validateBody(externalIntakeDeliverySchema),
    async (req, res, next) => {
      try {
        const result = await deliveryService.ingestExternalDelivery({
          rawApiKey: req.header('x-api-key'),
          idempotencyKey: req.header('idempotency-key'),
          input: req.body,
          requestId: req.requestId,
        });
        if (result.replayed) {
          res.setHeader('x-idempotent-replay', 'true');
        }
        res.status(result.statusCode).json(result.body);
      } catch (err) {
        next(err);
      }
    }
  );
  return router;
}

export function createGeocodeRouter(deps: {
  geocoding: GeocodingAdapter;
  requireAuth: RequestHandler;
}): Router {
  const router = Router();
  router.use(deps.requireAuth);

  router.get(
    '/search',
    validateQuery(geocodeSearchSchema),
    async (req, res, next) => {
      try {
        const { q } = req.query as unknown as { q: string };
        const results = await deps.geocoding.search(q);
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Geocoding results retrieved',
          data: results,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/reverse',
    validateQuery(geocodeReverseSchema),
    async (req, res, next) => {
      try {
        const { lat, lng } = req.query as unknown as { lat: number; lng: number };
        const result = await deps.geocoding.reverse(lat, lng);
        sendSuccess(req, res, {
          statusCode: 200,
          message: result ? 'Address resolved' : 'No address found',
          data: result,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

export function createApiKeysRouter(deps: {
  deliveryService: DeliveryService;
  requireAuth: RequestHandler;
  tenantContext: RequestHandler;
  requirePermission: (
    permission: Permission,
    opts?: { scope?: 'tenant' | 'global' }
  ) => RequestHandler;
}): Router {
  const router = Router();
  router.use(
    deps.requireAuth,
    deps.tenantContext,
    deps.requirePermission(PERMISSIONS.APIKEYS_MANAGE)
  );

  router.get('/', async (req, res, next) => {
    try {
      const items = await deps.deliveryService.listApiKeys(req.tenant!);
      sendSuccess(req, res, {
        statusCode: 200,
        message: 'API keys retrieved',
        data: items,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', validateBody(createApiKeySchema), async (req, res, next) => {
    try {
      const created = await deps.deliveryService.createApiKey(
        req.tenant!,
        req.auth!.user,
        req.body,
        getRequestMeta(req)
      );
      sendSuccess(req, res, {
        statusCode: 201,
        message: 'API key created (save the secret now — it will not be shown again)',
        data: created,
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      const revoked = await deps.deliveryService.revokeApiKey(
        req.tenant!,
        req.auth!.user,
        String(req.params['id'] ?? ''),
        getRequestMeta(req)
      );
      sendSuccess(req, res, {
        statusCode: 200,
        message: 'API key revoked',
        data: revoked,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
