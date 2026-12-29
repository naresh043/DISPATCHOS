/**
 * Lightweight infrastructure adapter interfaces for DispatchOS's ₹0 Redis-free mode.
 *
 * By default, DispatchOS runs on a single backend instance + MongoDB (Atlas M0 / rs0)
 * using in-memory cache/lock implementations paired with MongoDB ACID transactions and
 * partial unique indexes. When horizontal multi-instance scaling is needed later,
 * Redis / BullMQ implementations can be plugged behind these exact interfaces.
 */

export interface CacheStore {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T, ttlMs: number): Promise<void>;
  delete(key: string): Promise<void>;
}

interface CacheEntry {
  value: unknown;
  expiresAt: number;
}

export class InMemoryCacheStore implements CacheStore {
  private readonly store = new Map<string, CacheEntry>();

  public async get<T>(key: string): Promise<T | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() >= entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value as T;
  }

  public async set<T>(key: string, value: T, ttlMs: number): Promise<void> {
    const expiresAt = Date.now() + Math.max(ttlMs, 1);
    this.store.set(key, { value, expiresAt });
    if (this.store.size > 5_000) {
      const now = Date.now();
      for (const [k, v] of this.store.entries()) {
        if (now >= v.expiresAt) {
          this.store.delete(k);
        }
      }
    }
  }

  public async delete(key: string): Promise<void> {
    this.store.delete(key);
  }
}

export interface DistributedLock {
  /**
   * Attempts to run `fn` under an exclusive lock for `key`.
   * Returns `{ acquired: false }` if the lock is currently held.
   *
   * Note: Dispatch correctness NEVER relies solely on InProcessLock —
   * MongoDB replica-set transactions and partial unique indexes enforce
   * cross-instance atomicity.
   */
  withLock<T>(
    key: string,
    ttlMs: number,
    fn: () => Promise<T>
  ): Promise<{ acquired: true; value: T } | { acquired: false }>;
}

export class InProcessLock implements DistributedLock {
  private readonly heldUntil = new Map<string, number>();

  public async withLock<T>(
    key: string,
    ttlMs: number,
    fn: () => Promise<T>
  ): Promise<{ acquired: true; value: T } | { acquired: false }> {
    const now = Date.now();
    const expiry = this.heldUntil.get(key);
    if (expiry !== undefined && expiry > now) {
      return { acquired: false };
    }
    this.heldUntil.set(key, now + ttlMs);
    try {
      const value = await fn();
      return { acquired: true, value };
    } finally {
      this.heldUntil.delete(key);
    }
  }
}

export interface ScheduledJobDescriptor {
  type: string;
  key: string;
  runAt: Date;
  payload: Record<string, unknown>;
}

export interface JobScheduler {
  readonly mode: 'mongo-poller' | 'bullmq-redis';
  enqueue(job: ScheduledJobDescriptor): Promise<void>;
  cancel(key: string): Promise<void>;
  start(): Promise<void>;
  stop(): Promise<void>;
}
