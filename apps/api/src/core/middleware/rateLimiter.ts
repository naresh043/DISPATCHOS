import rateLimit from 'express-rate-limit';
import { ERROR_CODES, getHttpStatusForErrorCode } from '@dispatchos/shared';
import type { AppEnv } from '../config/env.js';
import { sendError } from '../utils/response.js';

export function createAuthRateLimiter(
  env: Pick<AppEnv, 'AUTH_RATE_LIMIT_MAX'>
) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.AUTH_RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      sendError(req, res, {
        statusCode: getHttpStatusForErrorCode(ERROR_CODES.RATE_LIMIT_EXCEEDED),
        message: 'Too many authentication attempts. Please try again later.',
        error: {
          code: ERROR_CODES.RATE_LIMIT_EXCEEDED,
        },
      });
    },
  });
}
