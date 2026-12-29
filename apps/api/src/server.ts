import { createEmailService } from './adapters/email/emailService.js';
import { InProcessLock } from './adapters/infra/index.js';
import { createApp } from './app.js';
import {
  connectMongo,
  disconnectMongo,
  pingMongo,
} from './config/database.js';
import { getEnv } from './config/env.js';
import { createLogger } from './config/logger.js';
import { connectRedis, disconnectRedis, pingRedis } from './config/redis.js';
import { DispatchService } from './modules/dispatch/dispatch.service.js';
import { OfferTimeoutWorker } from './modules/dispatch/offerTimeoutWorker.js';
import { createMongooseRepositories } from './repositories/mongooseRepositories.js';

async function bootstrap(): Promise<void> {
  const env = getEnv();
  const logger = createLogger(env);

  try {
    if (!env.MONGODB_URI) {
      logger.warn('MONGODB_URI is empty; set your MongoDB Atlas M0 or local rs0 URI in .env. /ready will report unavailable until configured.');
    } else {
      await connectMongo(env.MONGODB_URI);
      logger.info('Connected to MongoDB');
    }
  } catch (err) {
    logger.warn({ err }, 'Initial MongoDB connection failed; /ready will report unavailable until connected');
  }

  if (env.REDIS_ENABLED) {
    try {
      await connectRedis(env.REDIS_URL, (err) => {
        logger.warn({ err: err.message }, 'Redis connection error');
      });
      logger.info('Connected to Redis');
    } catch (err) {
      logger.warn({ err }, 'Initial Redis connection failed; /ready will report unavailable until connected');
    }
  } else {
    logger.info('Redis is disabled (REDIS_ENABLED=false); running in ₹0 MongoDB + in-memory mode');
  }

  const repos = createMongooseRepositories();
  const emailService = createEmailService(env, logger);
  const distributedLock = new InProcessLock();
  const dispatchService = new DispatchService({ repos, lock: distributedLock });
  const timeoutWorker = new OfferTimeoutWorker({
    dispatchService,
    logger,
    intervalMs: 2_000,
  });

  if (env.MONGODB_URI) {
    timeoutWorker.start();
  }

  const app = createApp({
    env,
    logger,
    repos,
    emailService,
    distributedLock,
    readinessChecks: {
      checkMongo: async () =>
        env.MONGODB_URI
          ? pingMongo()
          : {
              ok: false,
              latencyMs: 0,
              error: 'MONGODB_URI is not configured in .env',
            },
      ...(env.REDIS_ENABLED
        ? { checkRedis: () => pingRedis(env.REDIS_URL) }
        : {}),
    },
  });

  const server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT }, 'DispatchOS API server listening');
  });

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'Shutting down DispatchOS API gracefully');
    timeoutWorker.stop();
    server.close(async () => {
      await Promise.allSettled([disconnectMongo(), disconnectRedis()]);
      logger.info('Shutdown complete');
      process.exit(0);
    });
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
}

void bootstrap();
