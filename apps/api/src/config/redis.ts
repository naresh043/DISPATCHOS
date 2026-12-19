import { Redis } from 'ioredis';
import type { DependencyHealth } from './database.js';

let redisClient: Redis | null = null;

export function createRedisClient(
  redisUrl: string,
  onError?: (err: Error) => void
): Redis {
  const client = new Redis(redisUrl, {
    lazyConnect: true,
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    connectTimeout: 5000,
    retryStrategy: (times) => Math.min(times * 500, 10_000),
  });
  client.on('error', (err) => {
    if (onError) {
      onError(err);
    }
  });
  return client;
}

export function getRedisClient(
  redisUrl: string,
  onError?: (err: Error) => void
): Redis {
  if (!redisClient) {
    redisClient = createRedisClient(redisUrl, onError);
  }
  return redisClient;
}

export async function connectRedis(
  redisUrl: string,
  onError?: (err: Error) => void
): Promise<Redis> {
  const client = getRedisClient(redisUrl, onError);
  if (client.status === 'wait') {
    await client.connect();
  }
  return client;
}

export async function disconnectRedis(): Promise<void> {
  if (redisClient) {
    const client = redisClient;
    redisClient = null;
    await client.quit().catch(() => {
      client.disconnect();
    });
  }
}

export async function pingRedis(redisUrl: string): Promise<DependencyHealth> {
  const startedAt = Date.now();
  try {
    const client = getRedisClient(redisUrl);
    if (client.status !== 'ready') {
      return {
        ok: false,
        latencyMs: Date.now() - startedAt,
        error: `Redis client status is "${client.status}"`,
      };
    }
    const response = await client.ping();
    return {
      ok: response === 'PONG',
      latencyMs: Date.now() - startedAt,
      ...(response !== 'PONG' ? { error: `Unexpected ping reply: ${response}` } : {}),
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : 'Redis ping failed',
    };
  }
}
