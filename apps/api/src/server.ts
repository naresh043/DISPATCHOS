import { createEmailService } from './adapters/email/emailService.js';
import { createApp } from './app.js';
import {
  connectMongo,
  disconnectMongo,
  pingMongo,
} from './config/database.js';
import { getEnv } from './config/env.js';
import { createLogger } from './config/logger.js';
import { connectRedis, disconnectRedis, pingRedis } from './config/redis.js';
import { createMongooseRepositories } from './repositories/mongooseRepositories.js';

async function bootstrap(): Promise<void> {
  const env = getEnv();
  const logger = createLogger(env);

  try {
    await connectMongo(env.MONGODB_URI);
    logger.info('Connected to MongoDB');
  } catch (err) {
    logger.warn({ err }, 'Initial MongoDB connection failed; /ready will report unavailable until connected');
  }

  try {
    await connectRedis(env.REDIS_URL, (err) => {
      logger.warn({ err: err.message }, 'Redis connection error');
    });
    logger.info('Connected to Redis');
  } catch (err) {
    logger.warn({ err }, 'Initial Redis connection failed; /ready will report unavailable until connected');
  }

  const repos = createMongooseRepositories();
  const emailService = createEmailService(env, logger);

  const app = createApp({
    env,
    logger,
    repos,
    emailService,
    readinessChecks: {
      checkMongo: pingMongo,
      checkRedis: () => pingRedis(env.REDIS_URL),
    },
  });

  const server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT }, 'DispatchOS API server listening');
  });

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'Shutting down DispatchOS API gracefully');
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
