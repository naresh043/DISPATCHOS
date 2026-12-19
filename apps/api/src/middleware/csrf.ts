import type { NextFunction, Request, Response } from 'express';
import { ERROR_CODES } from '@dispatchos/shared';
import type { AppEnv } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

export const CSRF_HEADER_NAME = 'x-dispatchos-csrf';
export const CSRF_HEADER_VALUE = '1';

export function createCsrfProtection(env: Pick<AppEnv, 'CORS_ORIGINS'>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const csrfHeader = req.header(CSRF_HEADER_NAME);
    if (csrfHeader !== CSRF_HEADER_VALUE) {
      next(
        new AppError({
          code: ERROR_CODES.AUTH_CSRF_INVALID,
          message: 'Missing or invalid CSRF protection header',
        })
      );
      return;
    }

    const origin = req.header('origin');
    const referer = req.header('referer');

    if (origin) {
      if (!env.CORS_ORIGINS.includes(origin)) {
        next(
          new AppError({
            code: ERROR_CODES.AUTH_CSRF_INVALID,
            message: 'Request origin is not permitted for this auth operation',
          })
        );
        return;
      }
    } else if (referer) {
      try {
        const refererOrigin = new URL(referer).origin;
        if (!env.CORS_ORIGINS.includes(refererOrigin)) {
          next(
            new AppError({
              code: ERROR_CODES.AUTH_CSRF_INVALID,
              message: 'Request referer origin is not permitted',
            })
          );
          return;
        }
      } catch {
        next(
          new AppError({
            code: ERROR_CODES.AUTH_CSRF_INVALID,
            message: 'Invalid referer header',
          })
        );
        return;
      }
    }

    next();
  };
}
