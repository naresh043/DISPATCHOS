import { Router, type Request, type RequestHandler } from 'express';
import {
  PERMISSIONS,
  acceptOfferSchema,
  autoAssignSchema,
  manualAssignSchema,
  rejectOfferSchema,
  type Permission,
} from '@dispatchos/shared';
import { validateBody } from '../../core/middleware/validate.js';
import { sendSuccess } from '../../core/utils/response.js';
import type { RequestMeta } from '../auth/auth.service.js';
import type { DispatchService } from './dispatch.service.js';

function getRequestMeta(req: Request): RequestMeta {
  return {
    ipAddress: req.ip ?? req.socket.remoteAddress ?? '',
    userAgent: (req.header('user-agent') ?? '').slice(0, 512),
    requestId: req.requestId,
  };
}

export function createDispatchRouter(deps: {
  dispatchService: DispatchService;
  requireAuth: RequestHandler;
  tenantContext: RequestHandler;
  requirePermission: (
    permission: Permission,
    opts?: { scope?: 'tenant' | 'global' }
  ) => RequestHandler;
}): Router {
  const router = Router();
  router.use(deps.requireAuth, deps.tenantContext);

  router.get(
    '/queue',
    deps.requirePermission(PERMISSIONS.DISPATCH_READ),
    async (req, res, next) => {
      try {
        const queue = await deps.dispatchService.getQueue(req.tenant!);
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Dispatch queue retrieved',
          data: queue,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/deliveries/:deliveryId/candidates',
    deps.requirePermission(PERMISSIONS.DISPATCH_READ),
    async (req, res, next) => {
      try {
        const candidates = await deps.dispatchService.getScoredCandidates(
          req.tenant!,
          String(req.params['deliveryId'] ?? '')
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Dispatch candidates scored',
          data: candidates,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/auto-assign',
    deps.requirePermission(PERMISSIONS.DISPATCH_ASSIGN),
    validateBody(autoAssignSchema),
    async (req, res, next) => {
      try {
        const offer = await deps.dispatchService.autoAssign(
          req.tenant!,
          req.auth!.user,
          req.body.deliveryId,
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Dispatch offer sent to top-scored driver (45s window)',
          data: offer,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/assign',
    deps.requirePermission(PERMISSIONS.DISPATCH_ASSIGN),
    validateBody(manualAssignSchema),
    async (req, res, next) => {
      try {
        const result = await deps.dispatchService.manualAssign(
          req.tenant!,
          req.auth!.user,
          req.body,
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Delivery manually assigned to driver',
          data: result,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/offers/:assignmentId/accept',
    deps.requirePermission(PERMISSIONS.DISPATCH_OFFER_RESPOND),
    validateBody(acceptOfferSchema),
    async (req, res, next) => {
      try {
        const result = await deps.dispatchService.acceptOffer(
          req.tenant!,
          req.auth!.user,
          String(req.params['assignmentId'] ?? ''),
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Dispatch offer accepted',
          data: result,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/offers/:assignmentId/reject',
    deps.requirePermission(PERMISSIONS.DISPATCH_OFFER_RESPOND),
    validateBody(rejectOfferSchema),
    async (req, res, next) => {
      try {
        const result = await deps.dispatchService.rejectOffer(
          req.tenant!,
          req.auth!.user,
          String(req.params['assignmentId'] ?? ''),
          req.body.rejectionReason,
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: result.cascadedOffer
            ? 'Offer rejected — cascaded to next eligible driver'
            : 'Offer rejected',
          data: result,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/drivers/me/assignments',
    deps.requirePermission(PERMISSIONS.DRIVERS_SELF_MANAGE),
    async (req, res, next) => {
      try {
        const data = await deps.dispatchService.getMyDriverAssignments(
          req.tenant!,
          req.auth!.user
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Driver assignments retrieved',
          data,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
