import { Router, type Request, type RequestHandler } from 'express';
import {
  PERMISSIONS,
  acceptInvitationSchema,
  createOrganizationSchema,
  inviteMemberSchema,
  membersFilterQuerySchema,
  updateMemberRoleSchema,
  updateOrganizationSchema,
} from '@dispatchos/shared';
import type { Permission } from '@dispatchos/shared';
import { validateBody, validateQuery } from '../../core/middleware/validate.js';
import { sendSuccess } from '../../core/utils/response.js';
import type { RequestMeta } from '../auth/auth.service.js';
import type { OrganizationService } from './organization.service.js';

function getRequestMeta(req: Request): RequestMeta {
  return {
    ipAddress: req.ip ?? req.socket.remoteAddress ?? '',
    userAgent: (req.header('user-agent') ?? '').slice(0, 512),
    requestId: req.requestId,
  };
}

export function createOrganizationRouter(options: {
  organizationService: OrganizationService;
  requireAuth: RequestHandler;
  tenantContext: RequestHandler;
  requirePermission: (permission: Permission, opts?: { scope?: 'tenant' | 'global' }) => RequestHandler;
}): Router {
  const router = Router();

  router.post(
    '/',
    options.requireAuth,
    validateBody(createOrganizationSchema),
    async (req, res, next) => {
      try {
        const result = await options.organizationService.createOrganization(
          req.auth!.user,
          req.body,
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 201,
          message: 'Organization created successfully',
          data: result,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/invitations/accept',
    options.requireAuth,
    validateBody(acceptInvitationSchema),
    async (req, res, next) => {
      try {
        const membership = await options.organizationService.acceptInvitation(
          req.auth!.user,
          req.body,
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Invitation accepted successfully',
          data: membership,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/current',
    options.requireAuth,
    options.tenantContext,
    options.requirePermission(PERMISSIONS.ORG_READ),
    (req, res) => {
      const org = options.organizationService.getCurrentOrganization(req.tenant!);
      sendSuccess(req, res, {
        statusCode: 200,
        message: 'Current organization retrieved',
        data: org,
      });
    }
  );

  router.patch(
    '/current',
    options.requireAuth,
    options.tenantContext,
    options.requirePermission(PERMISSIONS.ORG_WRITE),
    validateBody(updateOrganizationSchema),
    async (req, res, next) => {
      try {
        const org = await options.organizationService.updateCurrentOrganization(
          req.tenant!,
          req.auth!.user,
          req.body,
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Organization updated successfully',
          data: org,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/members',
    options.requireAuth,
    options.tenantContext,
    options.requirePermission(PERMISSIONS.MEMBERS_READ),
    validateQuery(membersFilterQuerySchema),
    async (req, res, next) => {
      try {
        const query = req.query as unknown as {
          page: number;
          limit: number;
          sortOrder: 'asc' | 'desc';
          status?: 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'REVOKED';
          role?:
            | 'BUSINESS_OWNER'
            | 'BUSINESS_ADMIN'
            | 'HUB_MANAGER'
            | 'DISPATCHER'
            | 'DELIVERY_PARTNER'
            | 'CUSTOMER';
        };
        const result = await options.organizationService.listMembers(
          req.tenant!,
          query
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Organization members retrieved',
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
    '/members/invite',
    options.requireAuth,
    options.tenantContext,
    options.requirePermission(PERMISSIONS.MEMBERS_WRITE),
    validateBody(inviteMemberSchema),
    async (req, res, next) => {
      try {
        const membership = await options.organizationService.inviteMember(
          req.tenant!,
          req.auth!.user,
          req.body,
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 201,
          message: 'Invitation created and sent',
          data: membership,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/members/:id/role',
    options.requireAuth,
    options.tenantContext,
    options.requirePermission(PERMISSIONS.MEMBERS_WRITE),
    validateBody(updateMemberRoleSchema),
    async (req, res, next) => {
      try {
        const memberId = String(req.params['id'] ?? '');
        const membership = await options.organizationService.updateMemberRole(
          req.tenant!,
          req.auth!.user,
          memberId,
          req.body,
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Member role updated successfully',
          data: membership,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/members/:id',
    options.requireAuth,
    options.tenantContext,
    options.requirePermission(PERMISSIONS.MEMBERS_WRITE),
    async (req, res, next) => {
      try {
        const memberId = String(req.params['id'] ?? '');
        const membership = await options.organizationService.revokeMember(
          req.tenant!,
          req.auth!.user,
          memberId,
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Member access revoked successfully',
          data: membership,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
