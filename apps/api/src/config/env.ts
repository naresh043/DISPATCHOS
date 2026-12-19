import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, '../../../../.env');
const localEnvPath = path.resolve(__dirname, '../../.env');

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
  MONGODB_URI: z
    .string()
    .trim()
    .min(1)
    .default('mongodb://localhost:27017/dispatchos?replicaSet=rs0&directConnection=true'),
  REDIS_URL: z.string().trim().min(1).default('redis://localhost:6379'),
  JWT_ACCESS_SECRET: z
    .string()
    .min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  OTP_ENCRYPTION_KEY: z
    .string()
    .min(32, 'OTP_ENCRYPTION_KEY must be at least 32 characters'),
  JWT_ACCESS_EXPIRES_IN: z.string().trim().min(1).default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().trim().min(1).default('7d'),
  COOKIE_SECURE: booleanFromEnv.default(false),
  COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  PAYMENT_GATEWAY: z.enum(['sandbox', 'razorpay', 'stripe']).default('sandbox'),
  PAYMENT_WEBHOOK_SECRET: z
    .string()
    .min(16, 'PAYMENT_WEBHOOK_SECRET must be at least 16 characters'),
  STORAGE_DRIVER: z.enum(['minio', 'local']).default('minio'),
  EMAIL_DRIVER: z.enum(['smtp', 'console']).default('smtp'),
});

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
