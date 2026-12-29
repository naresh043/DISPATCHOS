import { Router, type Request, type RequestHandler } from 'express';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  switchOrgSchema,
} from '@dispatchos/shared';
import type { AppEnv } from '../../core/config/env.js';
import { createCsrfProtection } from '../../core/middleware/csrf.js';
import { validateBody } from '../../core/middleware/validate.js';
import {
  REFRESH_COOKIE_NAME,
  clearRefreshCookie,
  setRefreshCookie,
} from '../../core/utils/cookies.js';
import { sendSuccess } from '../../core/utils/response.js';
import type { AuthService, RequestMeta } from './auth.service.js';

function getRequestMeta(req: Request): RequestMeta {
  return {
    ipAddress: req.ip ?? req.socket.remoteAddress ?? '',
    userAgent: (req.header('user-agent') ?? '').slice(0, 512),
    requestId: req.requestId,
  };
}

export function createAuthRouter(options: {
  env: AppEnv;
  authService: AuthService;
  requireAuth: RequestHandler;
  authRateLimiter: RequestHandler;
}): Router {
  const router = Router();
  const csrfProtection = createCsrfProtection(options.env);

  router.post(
    '/register',
    options.authRateLimiter,
    validateBody(registerSchema),
    async (req, res, next) => {
      try {
        const result = await options.authService.register(
          req.body,
          getRequestMeta(req)
        );
        setRefreshCookie(res, result.rawRefreshToken, options.env);
        sendSuccess(req, res, {
          statusCode: 201,
          message: 'Account created successfully',
          data: {
            accessToken: result.accessToken,
            expiresInSeconds: result.expiresInSeconds,
            session: result.session,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/login',
    options.authRateLimiter,
    validateBody(loginSchema),
    async (req, res, next) => {
      try {
        const result = await options.authService.login(
          req.body,
          getRequestMeta(req)
        );
        setRefreshCookie(res, result.rawRefreshToken, options.env);
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Logged in successfully',
          data: {
            accessToken: result.accessToken,
            expiresInSeconds: result.expiresInSeconds,
            session: result.session,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/refresh',
    options.authRateLimiter,
    csrfProtection,
    async (req, res, next) => {
      try {
        const rawCookie = (req.cookies as Record<string, string | undefined>)[
          REFRESH_COOKIE_NAME
        ];
        const result = await options.authService.refresh(
          rawCookie,
          getRequestMeta(req)
        );
        setRefreshCookie(res, result.rawRefreshToken, options.env);
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Session refreshed successfully',
          data: {
            accessToken: result.accessToken,
            expiresInSeconds: result.expiresInSeconds,
            session: result.session,
          },
        });
      } catch (err) {
        clearRefreshCookie(res, options.env);
        next(err);
      }
    }
  );

  router.post('/logout', csrfProtection, async (req, res, next) => {
    try {
      const rawCookie = (req.cookies as Record<string, string | undefined>)[
        REFRESH_COOKIE_NAME
      ];
      await options.authService.logout(
        rawCookie,
        req.auth?.userId ?? null,
        getRequestMeta(req)
      );
      clearRefreshCookie(res, options.env);
      sendSuccess(req, res, {
        statusCode: 200,
        message: 'Logged out successfully',
        data: { loggedOut: true },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout-all', options.requireAuth, async (req, res, next) => {
    try {
      const revokedCount = await options.authService.logoutAll(
        req.auth!.user,
        getRequestMeta(req)
      );
      clearRefreshCookie(res, options.env);
      sendSuccess(req, res, {
        statusCode: 200,
        message: 'All sessions have been revoked',
        data: { revokedCount },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', options.requireAuth, async (req, res, next) => {
    try {
      const session = await options.authService.getMe(
        req.auth!.user,
        req.auth!.activeOrganizationId
      );
      sendSuccess(req, res, {
        statusCode: 200,
        message: 'Current session retrieved',
        data: session,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/switch-org',
    options.requireAuth,
    validateBody(switchOrgSchema),
    async (req, res, next) => {
      try {
        const result = await options.authService.switchOrganization(
          req.auth!.user,
          req.body.organizationId,
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Active organization switched',
          data: result,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/forgot-password',
    options.authRateLimiter,
    validateBody(forgotPasswordSchema),
    async (req, res, next) => {
      try {
        await options.authService.forgotPassword(req.body, getRequestMeta(req));
        sendSuccess(req, res, {
          statusCode: 200,
          message:
            'If an account exists for that email, a password reset link has been sent.',
          data: { requested: true },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/reset-password',
    options.authRateLimiter,
    validateBody(resetPasswordSchema),
    async (req, res, next) => {
      try {
        await options.authService.resetPassword(req.body, getRequestMeta(req));
        clearRefreshCookie(res, options.env);
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Password has been reset. Please sign in again.',
          data: { reset: true },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
