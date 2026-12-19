import pino, { type Logger } from 'pino';
import { pinoHttp, type HttpLogger } from 'pino-http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AppEnv } from './env.js';

export function createLogger(env: Pick<AppEnv, 'LOG_LEVEL' | 'NODE_ENV'>): Logger {
  return pino({
    level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL,
    base: {
      service: '@dispatchos/api',
      env: env.NODE_ENV,
    },
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        'req.headers["x-api-key"]',
        'res.headers["set-cookie"]',
        'req.body.password',
        'req.body.newPassword',
        'req.body.token',
        'passwordHash',
        'accessToken',
        'refreshToken',
      ],
      censor: '[REDACTED]',
    },
  });
}

export function createHttpLogger(logger: Logger): HttpLogger {
  return pinoHttp({
    logger,
    genReqId: (req: IncomingMessage & { requestId?: string }) =>
      req.requestId ?? 'unknown',
    customSuccessMessage: (req: IncomingMessage, res: ServerResponse) =>
      `${req.method ?? 'HTTP'} ${req.url ?? ''} -> ${res.statusCode}`,
    customErrorMessage: (req: IncomingMessage, res: ServerResponse) =>
      `${req.method ?? 'HTTP'} ${req.url ?? ''} -> ${res.statusCode}`,
  });
}
