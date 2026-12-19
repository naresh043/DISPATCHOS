import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export function requestIdMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const incomingHeader = req.header('x-request-id');
  const sanitizedId =
    incomingHeader && incomingHeader.trim().length > 0 && incomingHeader.length <= 128
      ? incomingHeader.trim()
      : randomUUID();

  req.requestId = sanitizedId;
  res.setHeader('x-request-id', sanitizedId);
  next();
}
