import { Router, type Request, type RequestHandler } from 'express';
import {
  GLOBAL_ROLES,
  PERMISSIONS,
  platformAuditLogsQuerySchema,
  platformOrganizationsQuerySchema,
  platformUpdateOrganizationSchema,
  type GlobalRole,
  type Permission,
} from '@dispatchos/shared';
import { validateBody, validateQuery } from '../../core/middleware/validate.js';
import { sendSuccess } from '../../core/utils/response.js';
import type { RequestMeta } from '../auth/auth.service.js';
import type { PlatformService } from './platform.service.js';

function getRequestMeta(req: Request): RequestMeta {
  return {
    ipAddress: req.ip ?? req.socket.remoteAddress ?? '',
    userAgent: (req.header('user-agent') ?? '').slice(0, 512),
    requestId: req.requestId,
  };
}

export function createPlatformRouter(options: {
  platformService: PlatformService;
  requireAuth: RequestHandler;
  requireGlobalRole: (role: GlobalRole) => RequestHandler;
  requirePermission: (permission: Permission, opts?: { scope?: 'tenant' | 'global' }) => RequestHandler;
}): Router {
  const router = Router();

  router.use(
    options.requireAuth,
    options.requireGlobalRole(GLOBAL_ROLES.SUPER_ADMIN),
    options.requirePermission(PERMISSIONS.PLATFORM_MANAGE, { scope: 'global' })
  );

  router.get(
    '/organizations',
    validateQuery(platformOrganizationsQuerySchema),
    async (req, res, next) => {
      try {
        const query = req.query as unknown as {
          page: number;
          limit: number;
          sortOrder: 'asc' | 'desc';
          status?: 'PENDING' | 'ACTIVE' | 'SUSPENDED';
          search?: string;
        };
        const result = await options.platformService.listOrganizations(query);
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Platform organizations retrieved',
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

  router.patch(
    '/organizations/:id',
    validateBody(platformUpdateOrganizationSchema),
    async (req, res, next) => {
      try {
        const orgId = String(req.params['id'] ?? '');
        const org = await options.platformService.updateOrganizationStatus(
          req.auth!.user,
          orgId,
          req.body,
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Organization status updated',
          data: org,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/audit-logs',
    validateQuery(platformAuditLogsQuerySchema),
    async (req, res, next) => {
      try {
        const query = req.query as unknown as {
          page: number;
          limit: number;
          sortOrder: 'asc' | 'desc';
          organizationId?: string;
          actorUserId?: string;
          action?: string;
        };
        const result = await options.platformService.listAuditLogs(query);
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Platform audit logs retrieved',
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

  return router;
}
