import { createServer } from 'node:http';
import { createEmailService } from './core/adapters/email/emailService.js';
import { InMemoryCacheStore, InProcessLock } from './core/adapters/infra/index.js';
import { createApp } from './app.js';
import {
  connectMongo,
  disconnectMongo,
  pingMongo,
} from './core/config/database.js';
import { getEnv } from './core/config/env.js';
import { createLogger } from './core/config/logger.js';
import { connectRedis, disconnectRedis, pingRedis } from './core/config/redis.js';
import type { DispatchService } from './modules/dispatch/dispatch.service.js';
import { OfferTimeoutWorker } from './modules/dispatch/offerTimeoutWorker.js';
import type { TrackingService } from './modules/tracking/tracking.service.js';
import {
  NoopRealtimeEmitter,
  SocketGateway,
  type RealtimeEmitter,
} from './core/realtime/socketGateway.js';
import { createMongooseRepositories } from './core/db/repositories/index.js';

class DelegatingRealtimeBus implements RealtimeEmitter {
  private delegate: RealtimeEmitter = new NoopRealtimeEmitter();
  public attach(gateway: RealtimeEmitter): void {
    this.delegate = gateway;
  }
  public emitDeliveryCreated(
    params: Parameters<RealtimeEmitter['emitDeliveryCreated']>[0]
  ): void {
    this.delegate.emitDeliveryCreated(params);
  }
  public emitDeliveryStatusUpdated(
    params: Parameters<RealtimeEmitter['emitDeliveryStatusUpdated']>[0]
  ): void {
    this.delegate.emitDeliveryStatusUpdated(params);
  }
  public emitDispatchOffer(
    params: Parameters<RealtimeEmitter['emitDispatchOffer']>[0]
  ): void {
    this.delegate.emitDispatchOffer(params);
  }
  public emitDispatchResolved(
    params: Parameters<RealtimeEmitter['emitDispatchResolved']>[0]
  ): void {
    this.delegate.emitDispatchResolved(params);
  }
  public emitDriverLocationUpdated(
    params: Parameters<RealtimeEmitter['emitDriverLocationUpdated']>[0]
  ): void {
    this.delegate.emitDriverLocationUpdated(params);
  }
}

async function bootstrap(): Promise<void> {
  const env = getEnv();
  const logger = createLogger(env);

  try {
    if (!env.MONGODB_URI) {
      logger.warn(
        'MONGODB_URI is empty; set your MongoDB Atlas M0 or local rs0 URI in .env. /ready will report unavailable until configured.'
      );
    } else {
      await connectMongo(env.MONGODB_URI);
      logger.info('Connected to MongoDB');
    }
  } catch (err) {
    logger.warn(
      { err },
      'Initial MongoDB connection failed; /ready will report unavailable until connected'
    );
  }

  if (env.REDIS_ENABLED) {
    try {
      await connectRedis(env.REDIS_URL, (err) => {
        logger.warn({ err: err.message }, 'Redis connection error');
      });
      logger.info('Connected to Redis');
    } catch (err) {
      logger.warn(
        { err },
        'Initial Redis connection failed; /ready will report unavailable until connected'
      );
    }
  } else {
    logger.info(
      'Redis is disabled (REDIS_ENABLED=false); running in ₹0 MongoDB + in-memory + single-node Socket.IO mode'
    );
  }

  const repos = createMongooseRepositories();
  const emailService = createEmailService(env, logger);
  const cacheStore = new InMemoryCacheStore();
  const distributedLock = new InProcessLock();
  const realtimeBus = new DelegatingRealtimeBus();

  let wiredDispatchService: DispatchService | null = null;
  let wiredTrackingService: TrackingService | null = null;

  const app = createApp({
    env,
    logger,
    repos,
    emailService,
    cacheStore,
    distributedLock,
    realtime: realtimeBus,
    onServicesReady: ({ dispatchService, trackingService }) => {
      wiredDispatchService = dispatchService;
      wiredTrackingService = trackingService;
    },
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

  const httpServer = createServer(app);
  const socketGateway = new SocketGateway({
    httpServer,
    env,
    repos,
    logger,
  });
  if (wiredTrackingService) {
    socketGateway.setTrackingHandler(wiredTrackingService);
  }
  realtimeBus.attach(socketGateway);

  const timeoutWorker = wiredDispatchService
    ? new OfferTimeoutWorker({
        dispatchService: wiredDispatchService,
        logger,
        intervalMs: 2_000,
      })
    : null;

  if (env.MONGODB_URI && timeoutWorker) {
    timeoutWorker.start();
  }

  httpServer.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, realtime: 'socket.io-single-node' },
      'DispatchOS API & Socket.IO server listening'
    );
  });

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'Shutting down DispatchOS API gracefully');
    timeoutWorker?.stop();
    await socketGateway.close().catch(() => {});
    httpServer.close(async () => {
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
