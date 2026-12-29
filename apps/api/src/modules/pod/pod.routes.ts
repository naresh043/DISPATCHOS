import express, { Router, type Request, type RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import {
  ERROR_CODES,
  PERMISSIONS,
  completeDeliverySchema,
  failDeliverySchema,
  hasPermissionInList,
  settlePaymentSchema,
  uploadProofSchema,
  verifyOtpSchema,
  type Permission,
} from '@dispatchos/shared';
import { validateBody } from '../../core/middleware/validate.js';
import { AppError } from '../../core/utils/AppError.js';
import { sendSuccess } from '../../core/utils/response.js';
import type { RequestMeta } from '../auth/auth.service.js';
import type { PodService } from './pod.service.js';

function getRequestMeta(req: Request): RequestMeta {
  return {
    ipAddress: req.ip ?? req.socket.remoteAddress ?? '',
    userAgent: (req.header('user-agent') ?? '').slice(0, 512),
    requestId: req.requestId,
  };
}

function requireAnyPermission(
  permissions: Permission[]
): RequestHandler {
  return (req, _res, next) => {
    const granted = req.tenant?.permissions ?? [];
    if (permissions.some((p) => hasPermissionInList(granted, p))) {
      next();
      return;
    }
    next(
      new AppError({
        code: ERROR_CODES.FORBIDDEN_INSUFFICIENT_PERMISSION,
        message: 'Insufficient permission for Proof of Delivery operation',
      })
    );
  };
}

/**
 * Mounted under /api/v1/deliveries alongside the core deliveries router.
 */
export function createPodRouter(deps: {
  podService: PodService;
  requireAuth: RequestHandler;
  tenantContext: RequestHandler;
  requirePermission: (
    permission: Permission,
    opts?: { scope?: 'tenant' | 'global' }
  ) => RequestHandler;
}): Router {
  const router = Router();

  const otpRateLimiter = rateLimit({
    windowMs: 60_000,
    max: 12,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message: 'OTP rate limit exceeded — please wait a minute',
      error: { code: ERROR_CODES.RATE_LIMIT_EXCEEDED },
    },
  });

  // Authenticated owning CUSTOMER-only OTP retrieval (works across providers without tenant switch!)
  router.get(
    '/:id/otp',
    deps.requireAuth,
    otpRateLimiter,
    async (req, res, next) => {
      try {
        const result = await deps.podService.getCustomerOtp(
          req.auth!.user,
          String(req.params['id'] ?? '')
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Delivery OTP retrieved',
          data: result,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // Scoped Proof & Completion Endpoints (auth attached per-route so sibling routers remain unaffected)
  const scopedAuth: RequestHandler[] = [deps.requireAuth, deps.tenantContext];

  router.get(
    '/:id/proof',
    ...scopedAuth,
    requireAnyPermission([
      PERMISSIONS.DELIVERIES_READ,
      PERMISSIONS.POD_SUBMIT,
      PERMISSIONS.POD_OVERRIDE,
    ]),
    async (req, res, next) => {
      try {
        const proof = await deps.podService.getProofSummary(
          req.tenant!,
          req.auth!.user,
          String(req.params['id'] ?? '')
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: proof ? 'Proof of delivery retrieved' : 'No proof recorded yet',
          data: proof,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/:id/proof/files/:kind',
    ...scopedAuth,
    requireAnyPermission([
      PERMISSIONS.DELIVERIES_READ,
      PERMISSIONS.POD_SUBMIT,
      PERMISSIONS.POD_OVERRIDE,
    ]),
    async (req, res, next) => {
      try {
        const rawKind = String(req.params['kind'] ?? '');
        if (rawKind !== 'photo' && rawKind !== 'signature') {
          throw new AppError({
            code: ERROR_CODES.VALIDATION_ERROR,
            message: 'File kind must be "photo" or "signature"',
          });
        }
        const file = await deps.podService.getProofFile(
          req.tenant!,
          req.auth!.user,
          String(req.params['id'] ?? ''),
          rawKind
        );
        res.setHeader('Content-Type', file.mimeType);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'private, max-age=300');
        res.status(200).send(file.buffer);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/verify-otp',
    otpRateLimiter,
    ...scopedAuth,
    requireAnyPermission([PERMISSIONS.POD_SUBMIT, PERMISSIONS.POD_OVERRIDE]),
    validateBody(verifyOtpSchema),
    async (req, res, next) => {
      try {
        const proof = await deps.podService.verifyOtp(
          req.tenant!,
          req.auth!.user,
          String(req.params['id'] ?? ''),
          req.body.otp
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Delivery OTP verified successfully',
          data: proof,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/proof',
    express.json({ limit: '8mb' }),
    ...scopedAuth,
    requireAnyPermission([PERMISSIONS.POD_SUBMIT, PERMISSIONS.POD_OVERRIDE]),
    validateBody(uploadProofSchema),
    async (req, res, next) => {
      try {
        const proof = await deps.podService.uploadProofArtifacts(
          req.tenant!,
          req.auth!.user,
          String(req.params['id'] ?? ''),
          req.body
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Proof of delivery uploaded',
          data: proof,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/complete',
    ...scopedAuth,
    requireAnyPermission([PERMISSIONS.POD_SUBMIT, PERMISSIONS.POD_OVERRIDE]),
    validateBody(completeDeliverySchema),
    async (req, res, next) => {
      try {
        const result = await deps.podService.completeDelivery(
          req.tenant!,
          req.auth!.user,
          String(req.params['id'] ?? ''),
          req.body,
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Delivery completed successfully',
          data: result,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/fail',
    ...scopedAuth,
    requireAnyPermission([
      PERMISSIONS.POD_SUBMIT,
      PERMISSIONS.DISPATCH_ASSIGN,
    ]),
    validateBody(failDeliverySchema),
    async (req, res, next) => {
      try {
        const result = await deps.podService.failDelivery(
          req.tenant!,
          req.auth!.user,
          String(req.params['id'] ?? ''),
          req.body,
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: 'Delivery marked as FAILED',
          data: result,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/payment/settle',
    ...scopedAuth,
    requireAnyPermission([
      PERMISSIONS.POD_SUBMIT,
      PERMISSIONS.DELIVERIES_STATUS_UPDATE,
      PERMISSIONS.DISPATCH_ASSIGN,
    ]),
    validateBody(settlePaymentSchema),
    async (req, res, next) => {
      try {
        const delivery = await deps.podService.settlePayment(
          req.tenant!,
          req.auth!.user,
          String(req.params['id'] ?? ''),
          req.body,
          getRequestMeta(req)
        );
        sendSuccess(req, res, {
          statusCode: 200,
          message: `Payment status updated to ${delivery.paymentStatus}`,
          data: delivery,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
