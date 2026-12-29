import mongoose from 'mongoose';

export interface DependencyHealth {
  ok: boolean;
  latencyMs: number;
  mode?: 'enabled' | 'disabled';
  error?: string;
}

export async function connectMongo(uri: string): Promise<void> {
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5000,
  });
}

export async function disconnectMongo(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export async function pingMongo(): Promise<DependencyHealth> {
  const startedAt = Date.now();
  try {
    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
      return {
        ok: false,
        latencyMs: Date.now() - startedAt,
        error: 'MongoDB connection is not ready',
      };
    }
    await mongoose.connection.db.admin().ping();
    return {
      ok: true,
      latencyMs: Date.now() - startedAt,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : 'MongoDB ping failed',
    };
  }
}
