import { Router, type Request, type RequestHandler } from 'express';
import {
  PERMISSIONS,
  createDriverSchema,
  createHubSchema,
  createVehicleSchema,
  createZoneSchema,
  driversFilterQuerySchema,
  hubsFilterQuerySchema,
  onboardDriverSchema,
  updateDriverAvailabilitySchema,
  updateDriverMembershipStatusSchema,
  updateDriverSchema,
  updateHubSchema,
  updateVehicleSchema,
  updateZoneSchema,
  vehiclesFilterQuerySchema,
  zoneLookupQuerySchema,
  zonesFilterQuerySchema,
  type DriversFilterQueryInput,
  type HubsFilterQueryInput,
  type Permission,
  type VehiclesFilterQueryInput,
  type ZoneLookupQueryInput,
  type ZonesFilterQueryInput,
} from '@dispatchos/shared';
import { validateBody, validateQuery } from '../../core/middleware/validate.js';
import { sendSuccess } from '../../core/utils/response.js';
import type { RequestMeta } from '../auth/auth.service.js';
import type { FleetService } from './fleet.service.js';

function getRequestMeta(req: Request): RequestMeta {
  return {
    ipAddress: req.ip ?? req.socket.remoteAddress ?? '',
    userAgent: (req.header('user-agent') ?? '').slice(0, 512),
    requestId: req.requestId,
  };
}

interface FleetRouterDeps {
  fleetService: FleetService;
  requireAuth: RequestHandler;
  tenantContext: RequestHandler;
  requirePermission: (
    permission: Permission,
    opts?: { scope?: 'tenant' | 'global' }
  ) => RequestHandler;
}

export function createHubsRouter(deps: FleetRouterDeps): Router {
  const router = Router();
  router.use(deps.requireAuth, deps.tenantContext);

  router.get(
    '/',
    deps.requirePermission(PERMISSIONS.HUBS_READ),
    validateQuery(hubsFilterQuerySchema),
    async (req, res, next) => {
      try {
        const query = req.query as unknown as HubsFilterQueryInput;
        const result = await deps.fleetService.listHubs(req.tenant!, query);
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Hubs retrieved successfully',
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

  router.get(
    '/:id',
    deps.requirePermission(PERMISSIONS.HUBS_READ),
    async (req, res, next) => {
      try {
        const hub = await deps.fleetService.getHub(
          req.tenant!,
          String(req.params['id'] ?? '')
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Hub retrieved successfully',
          data: hub,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/',
    deps.requirePermission(PERMISSIONS.HUBS_WRITE),
    validateBody(createHubSchema),
    async (req, res, next) => {
      try {
        const hub = await deps.fleetService.createHub(
          req.tenant!,
          req.auth!.user,
          req.body,
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 201,
          message: 'Hub created successfully',
          data: hub,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/:id',
    deps.requirePermission(PERMISSIONS.HUBS_WRITE),
    validateBody(updateHubSchema),
    async (req, res, next) => {
      try {
        const hub = await deps.fleetService.updateHub(
          req.tenant!,
          req.auth!.user,
          String(req.params['id'] ?? ''),
          req.body,
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Hub updated successfully',
          data: hub,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

export function createZonesRouter(deps: FleetRouterDeps): Router {
  const router = Router();
  router.use(deps.requireAuth, deps.tenantContext);

  router.get(
    '/lookup',
    deps.requirePermission(PERMISSIONS.ZONES_READ),
    validateQuery(zoneLookupQuerySchema),
    async (req, res, next) => {
      try {
        const query = req.query as unknown as ZoneLookupQueryInput;
        const result = await deps.fleetService.lookupZoneByPoint(
          req.tenant!,
          query.lat,
          query.lng
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: result.matched
            ? 'Matching delivery zone found'
            : 'Point is outside all active delivery zones',
          data: result,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/',
    deps.requirePermission(PERMISSIONS.ZONES_READ),
    validateQuery(zonesFilterQuerySchema),
    async (req, res, next) => {
      try {
        const query = req.query as unknown as ZonesFilterQueryInput;
        const result = await deps.fleetService.listZones(req.tenant!, query);
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Delivery zones retrieved successfully',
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
    deps.requirePermission(PERMISSIONS.ZONES_WRITE),
    validateBody(createZoneSchema),
    async (req, res, next) => {
      try {
        const zone = await deps.fleetService.createZone(
          req.tenant!,
          req.auth!.user,
          req.body,
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 201,
          message: 'Delivery zone created successfully',
          data: zone,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/:id',
    deps.requirePermission(PERMISSIONS.ZONES_WRITE),
    validateBody(updateZoneSchema),
    async (req, res, next) => {
      try {
        const zone = await deps.fleetService.updateZone(
          req.tenant!,
          req.auth!.user,
          String(req.params['id'] ?? ''),
          req.body,
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Delivery zone updated successfully',
          data: zone,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/:id',
    deps.requirePermission(PERMISSIONS.ZONES_WRITE),
    async (req, res, next) => {
      try {
        const zone = await deps.fleetService.disableZone(
          req.tenant!,
          req.auth!.user,
          String(req.params['id'] ?? ''),
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Delivery zone disabled successfully',
          data: zone,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

export function createVehiclesRouter(deps: FleetRouterDeps): Router {
  const router = Router();
  router.use(deps.requireAuth, deps.tenantContext);

  router.get(
    '/',
    deps.requirePermission(PERMISSIONS.DRIVERS_READ),
    validateQuery(vehiclesFilterQuerySchema),
    async (req, res, next) => {
      try {
        const query = req.query as unknown as VehiclesFilterQueryInput;
        const result = await deps.fleetService.listVehicles(req.tenant!, query);
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Vehicles retrieved successfully',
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
    deps.requirePermission(PERMISSIONS.DRIVERS_MANAGE),
    validateBody(createVehicleSchema),
    async (req, res, next) => {
      try {
        const vehicle = await deps.fleetService.createVehicle(
          req.tenant!,
          req.auth!.user,
          req.body,
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 201,
          message: 'Vehicle registered successfully',
          data: vehicle,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/:id',
    deps.requirePermission(PERMISSIONS.DRIVERS_MANAGE),
    validateBody(updateVehicleSchema),
    async (req, res, next) => {
      try {
        const vehicle = await deps.fleetService.updateVehicle(
          req.tenant!,
          req.auth!.user,
          String(req.params['id'] ?? ''),
          req.body,
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Vehicle updated successfully',
          data: vehicle,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

export function createDriversRouter(deps: FleetRouterDeps): Router {
  const router = Router();
  router.use(deps.requireAuth, deps.tenantContext);

  // Driver self-service routes (must come before /:id)
  router.get(
    '/me',
    deps.requirePermission(PERMISSIONS.DRIVERS_SELF_MANAGE),
    async (req, res, next) => {
      try {
        const driver = await deps.fleetService.getMyDriverProfile(
          req.tenant!,
          req.auth!.user
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Driver profile retrieved',
          data: driver,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/me/availability',
    deps.requirePermission(PERMISSIONS.DRIVERS_SELF_MANAGE),
    validateBody(updateDriverAvailabilitySchema),
    async (req, res, next) => {
      try {
        const driver = await deps.fleetService.updateMyAvailability(
          req.tenant!,
          req.auth!.user,
          req.body
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Driver availability updated',
          data: driver,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/',
    deps.requirePermission(PERMISSIONS.DRIVERS_READ),
    validateQuery(driversFilterQuerySchema),
    async (req, res, next) => {
      try {
        const query = req.query as unknown as DriversFilterQueryInput;
        const result = await deps.fleetService.listDrivers(req.tenant!, query);
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Drivers retrieved successfully',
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
    '/onboard',
    deps.requirePermission(PERMISSIONS.DRIVERS_MANAGE),
    validateBody(onboardDriverSchema),
    async (req, res, next) => {
      try {
        const result = await deps.fleetService.onboardDriver(
          req.tenant!,
          req.auth!.user,
          req.body,
          getRequestMeta(req)
        );
        const message = result.passwordSetupSent
          ? 'Driver onboarded and password setup email sent'
          : result.welcomeEmailSent
            ? 'Driver onboarded and welcome email sent'
            : result.emailError
              ? 'Driver onboarded, but email delivery failed'
              : result.passwordSetupUrl
                ? 'Driver onboarded — copy the setup link (SMTP not configured)'
                : 'Driver onboarded successfully';
        sendSuccess(req, res, {
          statusCode: 201,
          message,
          data: result,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/',
    deps.requirePermission(PERMISSIONS.DRIVERS_MANAGE),
    validateBody(createDriverSchema),
    async (req, res, next) => {
      try {
        const driver = await deps.fleetService.createDriver(
          req.tenant!,
          req.auth!.user,
          req.body,
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 201,
          message: 'Driver profile created successfully',
          data: driver,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/:id',
    deps.requirePermission(PERMISSIONS.DRIVERS_MANAGE),
    validateBody(updateDriverSchema),
    async (req, res, next) => {
      try {
        const driver = await deps.fleetService.updateDriver(
          req.tenant!,
          req.auth!.user,
          String(req.params['id'] ?? ''),
          req.body,
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Driver updated successfully',
          data: driver,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/:id/membership-status',
    deps.requirePermission(PERMISSIONS.DRIVERS_MANAGE),
    validateBody(updateDriverMembershipStatusSchema),
    async (req, res, next) => {
      try {
        const driver = await deps.fleetService.updateDriverMembershipStatus(
          req.tenant!,
          req.auth!.user,
          String(req.params['id'] ?? ''),
          req.body,
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Driver access status updated',
          data: driver,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/:id',
    deps.requirePermission(PERMISSIONS.DRIVERS_MANAGE),
    async (req, res, next) => {
      try {
        const result = await deps.fleetService.deleteDriver(
          req.tenant!,
          req.auth!.user,
          String(req.params['id'] ?? ''),
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Driver removed successfully',
          data: result,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
