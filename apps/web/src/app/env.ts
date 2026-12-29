import { z } from 'zod';

const webEnvSchema = z.object({
  VITE_API_BASE_URL: z
    .string()
    .trim()
    .min(1, 'VITE_API_BASE_URL is required')
    .refine(
      (val) => val.startsWith('http://') || val.startsWith('https://') || val.startsWith('/'),
      'VITE_API_BASE_URL must be an absolute http(s) URL or relative path starting with "/"'
    ),
  VITE_APP_NAME: z.string().trim().min(1).default('DispatchOS'),
});

export type WebEnv = z.infer<typeof webEnvSchema>;

export function parseWebEnv(
  rawEnv: Record<string, unknown>,
  options?: { isProd?: boolean }
): WebEnv {
  const isProd = options?.isProd ?? Boolean(rawEnv['PROD']);
  const apiBaseUrl =
    typeof rawEnv['VITE_API_BASE_URL'] === 'string' &&
    rawEnv['VITE_API_BASE_URL'].trim().length > 0
      ? rawEnv['VITE_API_BASE_URL']
      : isProd
        ? '/api/v1'
        : 'http://localhost:4000/api/v1';

  return webEnvSchema.parse({
    VITE_API_BASE_URL: apiBaseUrl,
    VITE_APP_NAME:
      typeof rawEnv['VITE_APP_NAME'] === 'string' &&
      rawEnv['VITE_APP_NAME'].trim().length > 0
        ? rawEnv['VITE_APP_NAME']
        : 'DispatchOS',
  });
}

export const webEnv: WebEnv = parseWebEnv(
  import.meta.env as unknown as Record<string, unknown>
);
