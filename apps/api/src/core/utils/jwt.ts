import jwt from 'jsonwebtoken';
import {
  ALL_GLOBAL_ROLES,
  ERROR_CODES,
  type GlobalRole,
} from '@dispatchos/shared';
import type { AppEnv } from '../config/env.js';
import { AppError } from './AppError.js';
import { parseDurationToMs } from './crypto.js';

export interface AccessTokenClaims {
  sub: string;
  globalRole: GlobalRole;
  orgId: string | null;
  tokenType: 'access';
  iat?: number;
  exp?: number;
  iss?: string;
  aud?: string;
}

export function getAccessTokenTtlSeconds(
  env: Pick<AppEnv, 'JWT_ACCESS_EXPIRES_IN'>
): number {
  return Math.floor(
    parseDurationToMs(env.JWT_ACCESS_EXPIRES_IN, 15 * 60 * 1000) / 1000
  );
}

export function signAccessToken(
  input: {
    userId: string;
    globalRole: GlobalRole;
    activeOrganizationId: string | null;
  },
  env: Pick<
    AppEnv,
    'JWT_ACCESS_SECRET' | 'JWT_ACCESS_EXPIRES_IN' | 'JWT_ISSUER' | 'JWT_AUDIENCE'
  >
): { token: string; expiresInSeconds: number } {
  const expiresInSeconds = getAccessTokenTtlSeconds(env);
  const claims: AccessTokenClaims = {
    sub: input.userId,
    globalRole: input.globalRole,
    orgId: input.activeOrganizationId,
    tokenType: 'access',
  };

  const token = jwt.sign(claims, env.JWT_ACCESS_SECRET, {
    algorithm: 'HS256',
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
    expiresIn: expiresInSeconds,
  });

  return { token, expiresInSeconds };
}

export function verifyAccessToken(
  token: string,
  env: Pick<AppEnv, 'JWT_ACCESS_SECRET' | 'JWT_ISSUER' | 'JWT_AUDIENCE'>
): AccessTokenClaims {
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
    });

    if (typeof decoded !== 'object' || decoded === null) {
      throw new AppError({
        code: ERROR_CODES.AUTH_TOKEN_INVALID,
        message: 'Invalid access token payload',
      });
    }

    const record = decoded as Record<string, unknown>;
    const sub = record['sub'];
    const globalRole = record['globalRole'];
    const orgId = record['orgId'];
    const tokenType = record['tokenType'];

    if (
      typeof sub !== 'string' ||
      sub.length === 0 ||
      tokenType !== 'access' ||
      typeof globalRole !== 'string' ||
      !ALL_GLOBAL_ROLES.includes(globalRole as GlobalRole) ||
      (orgId !== null && typeof orgId !== 'string')
    ) {
      throw new AppError({
        code: ERROR_CODES.AUTH_TOKEN_INVALID,
        message: 'Access token claims are invalid',
      });
    }

    return {
      sub,
      globalRole: globalRole as GlobalRole,
      orgId: orgId as string | null,
      tokenType: 'access',
      iat: typeof record['iat'] === 'number' ? record['iat'] : undefined,
      exp: typeof record['exp'] === 'number' ? record['exp'] : undefined,
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err instanceof jwt.TokenExpiredError) {
      throw new AppError({
        code: ERROR_CODES.AUTH_TOKEN_EXPIRED,
        message: 'Access token has expired',
      });
    }
    throw new AppError({
      code: ERROR_CODES.AUTH_TOKEN_INVALID,
      message: 'Access token is invalid',
    });
  }
}
