import type { NextFunction, Request, Response } from 'express';
import {
  ERROR_CODES,
  InvalidStateTransitionError,
  getHttpStatusForErrorCode,
} from '@dispatchos/shared';
import type { Logger } from 'pino';
import { ZodError } from 'zod';
import { AppError } from '../utils/AppError.js';
import { sendError } from '../utils/response.js';

export function notFoundHandler(req: Request, res: Response): void {
  sendError(req, res, {
    statusCode: getHttpStatusForErrorCode(ERROR_CODES.RESOURCE_NOT_FOUND),
    message: `Route ${req.method} ${req.originalUrl} not found`,
    error: {
      code: ERROR_CODES.RESOURCE_NOT_FOUND,
    },
  });
}

export function createErrorHandler(options: {
  logger: Logger;
  isProduction: boolean;
}) {
  return (
    err: unknown,
    req: Request,
    res: Response,
    _next: NextFunction
  ): void => {
    if (err instanceof AppError) {
      if (!err.isOperational || err.statusCode >= 500) {
        options.logger.error(
          { err, requestId: req.requestId, code: err.code },
          err.message
        );
      }
      sendError(req, res, {
        statusCode: err.statusCode,
        message: err.message,
        error: {
          code: err.code,
          ...(err.details ? { details: err.details } : {}),
        },
      });
      return;
    }

    if (err instanceof ZodError) {
      const details = err.issues.map((issue) => ({
        path: issue.path.join('.') || 'body',
        message: issue.message,
      }));
      sendError(req, res, {
        statusCode: getHttpStatusForErrorCode(ERROR_CODES.VALIDATION_ERROR),
        message: 'Request validation failed',
        error: {
          code: ERROR_CODES.VALIDATION_ERROR,
          details,
        },
      });
      return;
    }

    if (err instanceof InvalidStateTransitionError) {
      sendError(req, res, {
        statusCode: getHttpStatusForErrorCode(
          ERROR_CODES.INVALID_STATE_TRANSITION
        ),
        message: err.message,
        error: {
          code: ERROR_CODES.INVALID_STATE_TRANSITION,
          details: {
            machine: err.machine,
            from: err.from,
            to: err.to,
          },
        },
      });
      return;
    }

    // Handle MongoDB geo-index / duplicate-key driver errors cleanly instead of returning 500
    if (err && typeof err === 'object' && 'code' in err) {
      const mongoCode = (err as { code?: unknown }).code;
      if (mongoCode === 16755) {
        sendError(req, res, {
          statusCode: getHttpStatusForErrorCode(ERROR_CODES.VALIDATION_ERROR),
          message:
            'Invalid delivery zone polygon boundary (duplicate, collinear, or crossing vertices). Trace a simple closed perimeter and try again.',
          error: {
            code: ERROR_CODES.VALIDATION_ERROR,
          },
        });
        return;
      }
      if (mongoCode === 11000) {
        sendError(req, res, {
          statusCode: getHttpStatusForErrorCode(ERROR_CODES.DUPLICATE_RESOURCE),
          message: 'A record with the same unique identifier already exists.',
          error: {
            code: ERROR_CODES.DUPLICATE_RESOURCE,
          },
        });
        return;
      }
    }

    options.logger.error(
      { err, requestId: req.requestId },
      'Unhandled server error'
    );

    const message =
      !options.isProduction && err instanceof Error
        ? err.message
        : 'An unexpected internal error occurred';

    sendError(req, res, {
      statusCode: getHttpStatusForErrorCode(ERROR_CODES.INTERNAL_SERVER_ERROR),
      message,
      error: {
        code: ERROR_CODES.INTERNAL_SERVER_ERROR,
      },
    });
  };
}
