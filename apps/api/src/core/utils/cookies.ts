import type { CookieOptions, Response } from 'express';
import type { AppEnv } from '../config/env.js';
import { parseDurationToMs } from './crypto.js';

export const REFRESH_COOKIE_NAME = 'dispatchos_refresh';
export const REFRESH_COOKIE_PATH = '/api/v1/auth';

export function buildRefreshCookieOptions(
  env: Pick<
    AppEnv,
    'NODE_ENV' | 'COOKIE_SECURE' | 'COOKIE_SAME_SITE' | 'JWT_REFRESH_EXPIRES_IN'
  >
): CookieOptions {
  const isProd = env.NODE_ENV === 'production';
  const sameSite = env.COOKIE_SAME_SITE;
  const secure = isProd || env.COOKIE_SECURE || sameSite === 'none';

  return {
    httpOnly: true,
    secure,
    sameSite,
    path: REFRESH_COOKIE_PATH,
    maxAge: parseDurationToMs(env.JWT_REFRESH_EXPIRES_IN, 7 * 24 * 60 * 60 * 1000),
  };
}

export function setRefreshCookie(
  res: Response,
  rawRefreshToken: string,
  env: Pick<
    AppEnv,
    'NODE_ENV' | 'COOKIE_SECURE' | 'COOKIE_SAME_SITE' | 'JWT_REFRESH_EXPIRES_IN'
  >
): void {
  res.cookie(
    REFRESH_COOKIE_NAME,
    rawRefreshToken,
    buildRefreshCookieOptions(env)
  );
}

export function clearRefreshCookie(
  res: Response,
  env: Pick<
    AppEnv,
    'NODE_ENV' | 'COOKIE_SECURE' | 'COOKIE_SAME_SITE' | 'JWT_REFRESH_EXPIRES_IN'
  >
): void {
  const { maxAge: _maxAge, ...clearOptions } = buildRefreshCookieOptions(env);
  res.clearCookie(REFRESH_COOKIE_NAME, clearOptions);
}
