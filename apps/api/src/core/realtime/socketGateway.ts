import type { Server as HttpServer } from 'node:http';
import type { Logger } from 'pino';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import {
  ERROR_CODES,
  GLOBAL_ROLES,
  MEMBERSHIP_STATUSES,
  TENANT_ROLES,
  locationPingSchema,
  type DriverLiveLocationDto,
  type TenantRole,
} from '@dispatchos/shared';
import type { AppEnv } from '../config/env.js';
import type { Phase2Repositories } from '../db/repositories/types.js';
import { verifyAccessToken } from '../utils/jwt.js';

export interface RealtimeEmitter {
  emitDeliveryCreated(params: {
    organizationId: string;
    hubId: string;
    deliveryId: string;
    deliveryStatus: string;
    priority: string;
  }): void;
  emitDeliveryStatusUpdated(params: {
    organizationId: string;
    hubId: string;
    deliveryId: string;
    trackingToken: string;
    from: string | null;
    to: string;
    assignedDriverId: string | null;
    timestamp: string;
  }): void;
  emitDispatchOffer(params: {
    organizationId: string;
    hubId: string;
    driverId: string;
    assignmentId: string;
    deliveryId: string;
    attemptNumber: number;
    expiresAt: string;
  }): void;
  emitDispatchResolved(params: {
    event:
      | 'dispatch:accepted'
      | 'dispatch:rejected'
      | 'dispatch:offer-expired'
      | 'dispatch:escalation';
    organizationId: string;
    hubId?: string;
    deliveryId: string;
    driverId?: string;
    assignmentId?: string;
    reason?: string;
  }): void;
  emitDriverLocationUpdated(params: {
    organizationId: string;
    hubId: string;
    location: DriverLiveLocationDto;
    deliveries: Array<{ id: string; trackingToken: string }>;
  }): void;
}

export class NoopRealtimeEmitter implements RealtimeEmitter {
  public emitDeliveryCreated(): void {}
  public emitDeliveryStatusUpdated(): void {}
  public emitDispatchOffer(): void {}
  public emitDispatchResolved(): void {}
  public emitDriverLocationUpdated(): void {}
}

export interface SocketAuthData {
  mode: 'authenticated' | 'public_tracking';
  userId?: string;
  globalRole?: string;
  organizationId?: string;
  tenantRole?: TenantRole;
  hubIds?: string[];
  driverId?: string | null;
  trackingToken?: string;
  deliveryId?: string;
}

export interface TrackingPingHandler {
  ingestLocationPingByUser(params: {
    organizationId: string;
    userId: string;
    input: {
      deliveryId?: string | null;
      lat: number;
      lng: number;
      heading: number;
      speedKmh: number;
      timestamp: string;
    };
  }): Promise<DriverLiveLocationDto>;
}

/**
 * Single-node Socket.IO gateway implementing DispatchOS's zero-trust room model.
 * In ₹0 Redis-free mode (`REDIS_ENABLED=false`), broadcasts run in-process.
 * For horizontal multi-instance scaling, attach `@socket.io/redis-adapter`.
 */
export class SocketGateway implements RealtimeEmitter {
  public readonly io: SocketIOServer;
  private readonly env: AppEnv;
  private readonly repos: Phase2Repositories;
  private readonly logger: Logger;
  private trackingHandler: TrackingPingHandler | null = null;

  constructor(options: {
    httpServer: HttpServer;
    env: AppEnv;
    repos: Phase2Repositories;
    logger: Logger;
  }) {
    this.env = options.env;
    this.repos = options.repos;
    this.logger = options.logger;

    this.io = new SocketIOServer(options.httpServer, {
      cors: {
        origin: (origin, callback) => {
          if (!origin || this.env.CORS_ORIGINS.includes(origin)) {
            callback(null, true);
            return;
          }
          callback(new Error('Origin not allowed by Socket.IO CORS policy'));
        },
        credentials: true,
        methods: ['GET', 'POST'],
      },
      transports: ['websocket', 'polling'],
      pingInterval: 20_000,
      pingTimeout: 20_000,
    });

    this.registerAuthMiddleware();
    this.registerConnectionHandlers();
  }

  public setTrackingHandler(handler: TrackingPingHandler): void {
    this.trackingHandler = handler;
  }

  private registerAuthMiddleware(): void {
    this.io.use(async (socket, next) => {
      try {
        const auth = (socket.handshake.auth ?? {}) as Record<string, unknown>;
        const token = typeof auth['token'] === 'string' ? auth['token'].trim() : '';
        const trackingToken =
          typeof auth['trackingToken'] === 'string'
            ? auth['trackingToken'].trim()
            : '';

        // Mode B: Unauthenticated public tracking socket (strictly scoped, zero PII/OTP)
        if (!token && trackingToken) {
          const delivery = await this.repos.deliveries.findByTrackingToken(
            trackingToken
          );
          if (!delivery) {
            next(new Error(ERROR_CODES.DELIVERY_NOT_FOUND));
            return;
          }
          socket.data = {
            mode: 'public_tracking',
            trackingToken: delivery.trackingToken,
            deliveryId: delivery.id,
          } satisfies SocketAuthData;
          next();
          return;
        }

        // Mode A: Authenticated JWT socket
        if (!token) {
          next(new Error(ERROR_CODES.AUTH_UNAUTHORIZED));
          return;
        }

        const payload = verifyAccessToken(token, this.env);
        const user = await this.repos.users.findById(payload.sub);
        if (!user || !user.isActive) {
          next(new Error(ERROR_CODES.AUTH_UNAUTHORIZED));
          return;
        }
        if (user.passwordChangedAt && typeof payload.iat === 'number') {
          const changedSec = Math.floor(user.passwordChangedAt.getTime() / 1000);
          if (payload.iat < changedSec) {
            next(new Error(ERROR_CODES.AUTH_UNAUTHORIZED));
            return;
          }
        }

        const requestedOrgId =
          typeof auth['organizationId'] === 'string' && auth['organizationId'].trim()
            ? auth['organizationId'].trim()
            : payload.orgId;

        let organizationId: string | undefined;
        let tenantRole: TenantRole | undefined;
        let hubIds: string[] = [];
        let driverId: string | null = null;

        if (requestedOrgId) {
          const membership = await this.repos.memberships.findByOrgAndUser(
            requestedOrgId,
            user.id
          );
          if (membership && membership.status === MEMBERSHIP_STATUSES.ACTIVE) {
            organizationId = requestedOrgId;
            tenantRole = membership.role;
            hubIds = membership.hubIds;
            if (membership.role === TENANT_ROLES.DELIVERY_PARTNER) {
              const driver = await this.repos.drivers.findByOrgAndUser(
                requestedOrgId,
                user.id
              );
              driverId = driver?.id ?? null;
            }
          }
        }

        socket.data = {
          mode: 'authenticated',
          userId: user.id,
          globalRole: user.globalRole,
          organizationId,
          tenantRole,
          hubIds,
          driverId,
        } satisfies SocketAuthData;
        next();
      } catch {
        next(new Error(ERROR_CODES.AUTH_UNAUTHORIZED));
      }
    });
  }

  private registerConnectionHandlers(): void {
    this.io.on('connection', (socket: Socket) => {
      const data = socket.data as SocketAuthData;

      if (data.mode === 'public_tracking' && data.trackingToken) {
        void socket.join(`tracking:${data.trackingToken}`);
        socket.emit('tracking:connected', {
          trackingToken: data.trackingToken,
          mode: 'public_readonly',
        });
      } else if (data.mode === 'authenticated' && data.userId) {
        void socket.join(`user:${data.userId}`);

        if (data.organizationId && data.tenantRole) {
          if (
            data.tenantRole === TENANT_ROLES.BUSINESS_OWNER ||
            data.tenantRole === TENANT_ROLES.BUSINESS_ADMIN ||
            data.globalRole === GLOBAL_ROLES.SUPER_ADMIN
          ) {
            void socket.join(`org:${data.organizationId}`);
            void socket.join(`org:${data.organizationId}:dispatch`);
          } else if (data.tenantRole === TENANT_ROLES.DISPATCHER) {
            void socket.join(`org:${data.organizationId}:dispatch`);
            for (const hubId of data.hubIds ?? []) {
              void socket.join(`hub:${hubId}`);
            }
          } else if (data.tenantRole === TENANT_ROLES.HUB_MANAGER) {
            for (const hubId of data.hubIds ?? []) {
              void socket.join(`hub:${hubId}`);
            }
          } else if (data.tenantRole === TENANT_ROLES.DELIVERY_PARTNER && data.driverId) {
            void socket.join(`driver:${data.driverId}`);
          }
        }
      }

      // Guarded room subscription for a specific delivery
      socket.on(
        'room:subscribe:delivery',
        async (
          payload: { deliveryId?: string },
          ack?: (res: { ok: boolean; error?: string }) => void
        ) => {
          try {
            if (data.mode !== 'authenticated' || !data.userId) {
              ack?.({ ok: false, error: ERROR_CODES.AUTH_UNAUTHORIZED });
              return;
            }
            const deliveryId = String(payload?.deliveryId ?? '').trim();
            if (!deliveryId || !data.organizationId) {
              ack?.({ ok: false, error: ERROR_CODES.FORBIDDEN_INSUFFICIENT_PERMISSION });
              return;
            }
            const delivery = await this.repos.deliveries.findByOrgAndId(
              data.organizationId,
              deliveryId
            );
            if (!delivery) {
              ack?.({ ok: false, error: ERROR_CODES.DELIVERY_NOT_FOUND });
              return;
            }

            const allowed =
              data.tenantRole === TENANT_ROLES.BUSINESS_OWNER ||
              data.tenantRole === TENANT_ROLES.BUSINESS_ADMIN ||
              data.tenantRole === TENANT_ROLES.DISPATCHER ||
              (data.tenantRole === TENANT_ROLES.HUB_MANAGER &&
                (data.hubIds ?? []).includes(delivery.hubId)) ||
              (data.tenantRole === TENANT_ROLES.DELIVERY_PARTNER &&
                data.driverId === delivery.assignedDriverId) ||
              (data.tenantRole === TENANT_ROLES.CUSTOMER &&
                delivery.customerId === data.userId);

            if (!allowed) {
              ack?.({ ok: false, error: ERROR_CODES.FORBIDDEN_INSUFFICIENT_PERMISSION });
              return;
            }

            await socket.join(`delivery:${delivery.id}`);
            ack?.({ ok: true });
          } catch {
            ack?.({ ok: false, error: ERROR_CODES.INTERNAL_SERVER_ERROR });
          }
        }
      );

      // Public tracking token subscription (re-validated strictly against DB)
      socket.on(
        'tracking:subscribe',
        async (
          payload: { trackingToken?: string },
          ack?: (res: { ok: boolean; error?: string }) => void
        ) => {
          try {
            const token = String(payload?.trackingToken ?? '').trim();
            if (!token) {
              ack?.({ ok: false, error: ERROR_CODES.VALIDATION_ERROR });
              return;
            }
            const delivery = await this.repos.deliveries.findByTrackingToken(token);
            if (!delivery) {
              ack?.({ ok: false, error: ERROR_CODES.DELIVERY_NOT_FOUND });
              return;
            }
            await socket.join(`tracking:${delivery.trackingToken}`);
            ack?.({ ok: true });
          } catch {
            ack?.({ ok: false, error: ERROR_CODES.INTERNAL_SERVER_ERROR });
          }
        }
      );

      // Real-time driver GPS ping (strictly authenticated DELIVERY_PARTNER)
      socket.on(
        'driver:ping',
        async (
          rawPayload: unknown,
          ack?: (res: { ok: boolean; data?: DriverLiveLocationDto; error?: string }) => void
        ) => {
          try {
            if (
              data.mode !== 'authenticated' ||
              data.tenantRole !== TENANT_ROLES.DELIVERY_PARTNER ||
              !data.organizationId ||
              !data.userId
            ) {
              ack?.({ ok: false, error: ERROR_CODES.FORBIDDEN_INSUFFICIENT_PERMISSION });
              return;
            }
            if (!this.trackingHandler) {
              ack?.({ ok: false, error: ERROR_CODES.SERVICE_UNAVAILABLE });
              return;
            }
            const parsed = locationPingSchema.safeParse(rawPayload);
            if (!parsed.success) {
              ack?.({ ok: false, error: ERROR_CODES.VALIDATION_ERROR });
              return;
            }

            const result = await this.trackingHandler.ingestLocationPingByUser({
              organizationId: data.organizationId,
              userId: data.userId,
              input: parsed.data,
            });
            ack?.({ ok: true, data: result });
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'GPS ping rejected';
            ack?.({ ok: false, error: msg });
          }
        }
      );

      socket.on('disconnect', () => {
        this.logger.debug({ socketId: socket.id }, 'Socket disconnected');
      });
    });
  }

  public emitDeliveryCreated(params: {
    organizationId: string;
    hubId: string;
    deliveryId: string;
    deliveryStatus: string;
    priority: string;
  }): void {
    this.io
      .to(`org:${params.organizationId}:dispatch`)
      .to(`hub:${params.hubId}`)
      .emit('delivery:created', params);
  }

  public emitDeliveryStatusUpdated(params: {
    organizationId: string;
    hubId: string;
    deliveryId: string;
    trackingToken: string;
    from: string | null;
    to: string;
    assignedDriverId: string | null;
    timestamp: string;
  }): void {
    const internalPayload = {
      deliveryId: params.deliveryId,
      from: params.from,
      to: params.to,
      assignedDriverId: params.assignedDriverId,
      timestamp: params.timestamp,
    };
    this.io
      .to(`org:${params.organizationId}:dispatch`)
      .to(`hub:${params.hubId}`)
      .to(`delivery:${params.deliveryId}`)
      .emit('delivery:status-updated', internalPayload);

    // Zero-PII public projection — never emits internal IDs or OTPs
    this.io.to(`tracking:${params.trackingToken}`).emit('delivery:status-updated', {
      status: params.to,
      timestamp: params.timestamp,
    });
  }

  public emitDispatchOffer(params: {
    organizationId: string;
    hubId: string;
    driverId: string;
    assignmentId: string;
    deliveryId: string;
    attemptNumber: number;
    expiresAt: string;
  }): void {
    this.io.to(`driver:${params.driverId}`).emit('dispatch:offer', {
      assignmentId: params.assignmentId,
      deliveryId: params.deliveryId,
      attemptNumber: params.attemptNumber,
      expiresAt: params.expiresAt,
    });
    this.io
      .to(`org:${params.organizationId}:dispatch`)
      .to(`hub:${params.hubId}`)
      .emit('dispatch:offer', {
        deliveryId: params.deliveryId,
        driverId: params.driverId,
        attemptNumber: params.attemptNumber,
        expiresAt: params.expiresAt,
      });
  }

  public emitDispatchResolved(params: {
    event:
      | 'dispatch:accepted'
      | 'dispatch:rejected'
      | 'dispatch:offer-expired'
      | 'dispatch:escalation';
    organizationId: string;
    hubId?: string;
    deliveryId: string;
    driverId?: string;
    assignmentId?: string;
    reason?: string;
  }): void {
    let target = this.io.to(`org:${params.organizationId}:dispatch`);
    if (params.hubId) target = target.to(`hub:${params.hubId}`);
    if (params.driverId) target = target.to(`driver:${params.driverId}`);
    target.emit(params.event, {
      deliveryId: params.deliveryId,
      driverId: params.driverId,
      assignmentId: params.assignmentId,
      reason: params.reason,
    });
  }

  public emitDriverLocationUpdated(params: {
    organizationId: string;
    hubId: string;
    location: DriverLiveLocationDto;
    deliveries: Array<{ id: string; trackingToken: string }>;
  }): void {
    // Internal fleet & dispatch channels
    this.io
      .to(`org:${params.organizationId}:dispatch`)
      .to(`hub:${params.hubId}`)
      .to(`driver:${params.location.driverId}`)
      .emit('driver:location-updated', params.location);

    for (const del of params.deliveries) {
      this.io.to(`delivery:${del.id}`).emit('driver:location-updated', params.location);

      // Strictly sanitized public payload — zero internal driverId/deliveryId leak
      this.io
        .to(`tracking:${del.trackingToken}`)
        .emit('driver:location-updated', {
          lat: params.location.lat,
          lng: params.location.lng,
          heading: params.location.heading,
          speedKmh: params.location.speedKmh,
          etaMinutes: params.location.etaMinutes ?? null,
          updatedAt: params.location.updatedAt,
        });
    }
  }

  public async close(): Promise<void> {
    await new Promise<void>((resolve) => {
      this.io.close(() => resolve());
    });
  }
}
