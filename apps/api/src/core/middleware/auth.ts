import type { NextFunction, Request, Response } from 'express';
import {
  ERROR_CODES,
  type GlobalRole,
  MEMBERSHIP_STATUSES,
  ORGANIZATION_STATUSES,
  type Permission,
  TENANT_ROLES,
  getPermissionsForTenantRole,
  hasGlobalPermission,
  hasTenantPermission,
} from '@dispatchos/shared';
import type { AppEnv } from '../config/env.js';
import type { Phase2Repositories } from '../db/repositories/types.js';
import { AppError } from '../utils/AppError.js';
import { verifyAccessToken } from '../utils/jwt.js';

export function createAuthMiddleware(options: {
  env: Pick<AppEnv, 'JWT_ACCESS_SECRET' | 'JWT_ISSUER' | 'JWT_AUDIENCE'>;
  repos: Pick<Phase2Repositories, 'users' | 'organizations' | 'memberships'>;
}) {
  const requireAuth = async (
    req: Request,
    _res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const authHeader = req.header('authorization');
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        throw new AppError({
          code: ERROR_CODES.AUTH_UNAUTHORIZED,
          message: 'Authentication required',
        });
      }

      const token = authHeader.slice('Bearer '.length).trim();
      if (!token) {
        throw new AppError({
          code: ERROR_CODES.AUTH_UNAUTHORIZED,
          message: 'Authentication token is missing',
        });
      }

      const claims = verifyAccessToken(token, options.env);
      const user = await options.repos.users.findById(claims.sub);
      if (!user) {
        throw new AppError({
          code: ERROR_CODES.AUTH_UNAUTHORIZED,
          message: 'Authenticated account no longer exists',
        });
      }

      if (!user.isActive) {
        throw new AppError({
          code: ERROR_CODES.AUTH_ACCOUNT_SUSPENDED,
          message: 'Account has been suspended',
        });
      }

      // Reject access tokens issued before the most recent password change
      if (user.passwordChangedAt && typeof claims.iat === 'number') {
        const changedAtSec = Math.floor(user.passwordChangedAt.getTime() / 1000);
        if (claims.iat < changedAtSec) {
          throw new AppError({
            code: ERROR_CODES.AUTH_TOKEN_EXPIRED,
            message: 'Session invalidated due to password change',
          });
        }
      }

      req.auth = {
        userId: user.id,
        user,
        globalRole: user.globalRole,
        activeOrganizationId: claims.orgId,
        tokenIssuedAt: claims.iat,
      };
      next();
    } catch (err) {
      next(err);
    }
  };

  const requireGlobalRole = (requiredRole: GlobalRole) => {
    return (req: Request, _res: Response, next: NextFunction): void => {
      if (!req.auth) {
        next(
          new AppError({
            code: ERROR_CODES.AUTH_UNAUTHORIZED,
            message: 'Authentication required',
          })
        );
        return;
      }
      if (req.auth.globalRole !== requiredRole) {
        next(
          new AppError({
            code: ERROR_CODES.FORBIDDEN_GLOBAL_ROLE_REQUIRED,
            message: `Global role ${requiredRole} is required`,
          })
        );
        return;
      }
      next();
    };
  };

  const tenantContext = async (
    req: Request,
    _res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.auth) {
        throw new AppError({
          code: ERROR_CODES.AUTH_UNAUTHORIZED,
          message: 'Authentication required',
        });
      }

      // Zero trust: resolve active organization strictly from verified JWT claim, never req.body / req.query
      const organizationId = req.auth.activeOrganizationId;
      if (!organizationId) {
        throw new AppError({
          code: ERROR_CODES.TENANT_CONTEXT_MISSING,
          message: 'No active organization selected for this session',
        });
      }

      const [organization, membership] = await Promise.all([
        options.repos.organizations.findById(organizationId),
        options.repos.memberships.findByOrgAndUser(
          organizationId,
          req.auth.userId
        ),
      ]);

      if (!membership || membership.status !== MEMBERSHIP_STATUSES.ACTIVE) {
        throw new AppError({
          code: ERROR_CODES.TENANT_MEMBERSHIP_INACTIVE,
          message: 'Active membership in the current organization is required',
        });
      }

      if (!organization) {
        throw new AppError({
          code: ERROR_CODES.ORGANIZATION_NOT_FOUND,
          message: 'Active organization was not found',
        });
      }

      if (organization.status === ORGANIZATION_STATUSES.SUSPENDED) {
        throw new AppError({
          code: ERROR_CODES.TENANT_ORG_SUSPENDED,
          message: 'Organization is currently suspended',
        });
      }

      req.tenant = {
        organizationId: organization.id,
        organization,
        membershipId: membership.id,
        role: membership.role,
        hubIds: membership.hubIds,
        permissions: [...getPermissionsForTenantRole(membership.role)],
      };
      next();
    } catch (err) {
      next(err);
    }
  };

  const requirePermission = (
    permission: Permission,
    opts?: { scope?: 'tenant' | 'global' }
  ) => {
    const scope = opts?.scope ?? 'tenant';

    return (req: Request, _res: Response, next: NextFunction): void => {
      if (!req.auth) {
        next(
          new AppError({
            code: ERROR_CODES.AUTH_UNAUTHORIZED,
            message: 'Authentication required',
          })
        );
        return;
      }

      if (scope === 'global') {
        if (!hasGlobalPermission(req.auth.globalRole, permission)) {
          next(
            new AppError({
              code: ERROR_CODES.FORBIDDEN_INSUFFICIENT_PERMISSION,
              message: `Missing required platform permission: ${permission}`,
            })
          );
          return;
        }
        next();
        return;
      }

      if (!req.tenant) {
        next(
          new AppError({
            code: ERROR_CODES.TENANT_CONTEXT_MISSING,
            message: 'Tenant context is required for this endpoint',
          })
        );
        return;
      }

      if (!hasTenantPermission(req.tenant.role, permission)) {
        next(
          new AppError({
            code: ERROR_CODES.FORBIDDEN_INSUFFICIENT_PERMISSION,
            message: `Missing required permission: ${permission}`,
          })
        );
        return;
      }

      next();
    };
  };

  const requireHubScope = (extractHubIds: (req: Request) => string[]) => {
    return (req: Request, _res: Response, next: NextFunction): void => {
      if (!req.tenant) {
        next(
          new AppError({
            code: ERROR_CODES.TENANT_CONTEXT_MISSING,
            message: 'Tenant context is required',
          })
        );
        return;
      }
      if (req.tenant.role === TENANT_ROLES.HUB_MANAGER) {
        const requestedHubIds = extractHubIds(req);
        const disallowed = requestedHubIds.find(
          (hubId) => !req.tenant?.hubIds.includes(hubId)
        );
        if (disallowed) {
          next(
            new AppError({
              code: ERROR_CODES.HUB_SCOPE_DENIED,
              message: 'Access denied for hub outside assigned scope',
            })
          );
          return;
        }
      }
      next();
    };
  };

  return {
    requireAuth,
    requireGlobalRole,
    tenantContext,
    requirePermission,
    requireHubScope,
  };
}
