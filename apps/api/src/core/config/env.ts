import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, '../../../../../.env');
const localEnvPath = path.resolve(__dirname, '../../../.env');

let envLoaded = false;

export function loadEnvFiles(): void {
  if (envLoaded) return;
  dotenv.config({ path: rootEnvPath });
  dotenv.config({ path: localEnvPath, override: true });
  envLoaded = true;
}

const booleanFromEnv = z.preprocess((val) => {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    const normalized = val.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
  }
  return val;
}, z.boolean());

export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  CORS_ORIGINS: z
    .string()
    .trim()
    .min(1)
    .default('http://localhost:5173')
    .transform((raw) =>
      raw
        .split(',')
        .map((origin) => origin.trim())
        .filter((origin) => origin.length > 0)
    )
    .refine(
      (origins) => origins.length > 0 && !origins.includes('*'),
      'CORS_ORIGINS must list explicit origins and must never use wildcard "*" with credentials enabled'
    ),
  MONGODB_URI: z.string().trim().default(''),
  REDIS_ENABLED: booleanFromEnv.default(false),
  REDIS_URL: z.string().trim().default('redis://localhost:6379'),
  JWT_ACCESS_SECRET: z
    .string()
    .min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  JWT_ISSUER: z.string().trim().min(1).default('dispatchos-api'),
  JWT_AUDIENCE: z.string().trim().min(1).default('dispatchos-web'),
  OTP_ENCRYPTION_KEY: z
    .string()
    .min(32, 'OTP_ENCRYPTION_KEY must be at least 32 characters'),
  JWT_ACCESS_EXPIRES_IN: z.string().trim().min(1).default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().trim().min(1).default('7d'),
  COOKIE_SECURE: booleanFromEnv.default(false),
  COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  APP_WEB_URL: z.string().trim().url().default('http://localhost:5173'),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(10_000).default(20),
  INVITE_TOKEN_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(72),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().min(5).max(1440).default(30),
  PAYMENT_GATEWAY: z.enum(['sandbox', 'razorpay', 'stripe']).default('sandbox'),
  PAYMENT_WEBHOOK_SECRET: z
    .string()
    .min(16, 'PAYMENT_WEBHOOK_SECRET must be at least 16 characters'),
  STORAGE_DRIVER: z.enum(['minio', 'local']).default('minio'),
  EMAIL_DRIVER: z.enum(['smtp', 'console']).default('smtp'),
  SMTP_HOST: z.string().trim().min(1).default('localhost'),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
  SMTP_SECURE: booleanFromEnv.default(false),
  SMTP_USER: z.string().trim().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  EMAIL_FROM: z.string().trim().email().default('no-reply@dispatchos.local'),
  OSRM_BASE_URL: z
    .string()
    .trim()
    .url()
    .default('https://router.project-osrm.org'),
  NOMINATIM_BASE_URL: z
    .string()
    .trim()
    .url()
    .default('https://nominatim.openstreetmap.org'),
  NOMINATIM_USER_AGENT: z
    .string()
    .trim()
    .min(3)
    .default('DispatchOS/1.0 (dev@dispatchos.local)'),
}).refine(
  (env) => env.JWT_ACCESS_SECRET !== env.JWT_REFRESH_SECRET,
  {
    message: 'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct values',
    path: ['JWT_REFRESH_SECRET'],
  }
);

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(rawEnv: Record<string, string | undefined>): AppEnv {
  return envSchema.parse(rawEnv);
}

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    loadEnvFiles();
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}
