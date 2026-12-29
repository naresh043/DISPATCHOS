import type { Logger } from 'pino';
import {
  ERROR_CODES,
  TENANT_ROLES,
  haversineDistanceKm,
  type DriverLiveLocationDto,
  type LocationPingInput,
} from '@dispatchos/shared';
import type { CacheStore } from '../../core/adapters/infra/index.js';
import {
  buildInterpolatedPolyline,
  type RoutingAdapter,
} from '../../core/adapters/routing/routingAdapter.js';
import {
  NoopRealtimeEmitter,
  type RealtimeEmitter,
} from '../../core/realtime/socketGateway.js';
import type {
  DeliveryRecord,
  Phase2Repositories,
} from '../../core/db/repositories/types.js';
import type { TenantContext } from '../../core/types/express.js';
import { AppError } from '../../core/utils/AppError.js';

export const GPS_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const GPS_MAX_STALE_MS = 2 * 60 * 1000; // 2 minutes
export const GPS_MAX_FUTURE_MS = 30 * 1000; // 30 seconds clock skew allowance
export const GPS_MAX_SPEED_KMH = 180; // teleportation threshold
export const GPS_TELEPORT_MIN_DIST_KM = 0.2; // ignore sub-200m GPS jitter
export const LOCATION_PERSIST_MIN_INTERVAL_MS = 15_000; // 15 seconds throttle
export const LOCATION_PERSIST_MIN_DISPLACEMENT_KM = 0.05; // 50 meters throttle
export const LOCATION_HISTORY_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const TERMINAL_DELIVERY_STATUSES = new Set([
  'DELIVERED',
  'CANCELLED',
  'FAILED',
  'RETURNED',
]);

export interface DeliveryTrackingDetailDto {
  deliveryId: string;
  deliveryStatus: string;
  pickup: { address: string; coordinates: [number, number] };
  dropoff: { address: string; coordinates: [number, number] };
  routePolyline: [number, number][]; // [lng, lat][]
  routeSource: 'osrm' | 'interpolated-fallback';
  latestLocation: DriverLiveLocationDto | null;
  etaMinutes: number;
  trail: Array<{
    lat: number;
    lng: number;
    heading: number;
    speedKmh: number;
    recordedAt: string;
  }>;
}

export interface PublicTrackingRouteDto {
  routePolyline: [number, number][]; // [lng, lat][]
  routeSource: 'osrm' | 'interpolated-fallback';
  latestLocation: {
    lat: number;
    lng: number;
    heading: number;
    speedKmh: number;
    etaMinutes: number | null;
    updatedAt: string;
  } | null;
  trail: Array<{ lat: number; lng: number }>;
}

function estimateEtaMinutes(
  current: [number, number],
  target: [number, number],
  reportedSpeedKmh: number
): number {
  const roadKm = haversineDistanceKm(current, target) * 1.25;
  if (roadKm <= 0.1) return 1;
  // Blend reported speed into realistic urban range [16, 52] km/h
  const speed = Math.max(16, Math.min(52, reportedSpeedKmh > 5 ? reportedSpeedKmh : 26));
  return Math.max(1, Math.ceil((roadKm / speed) * 60));
}

export class TrackingService {
  private readonly repos: Phase2Repositories;
  private readonly cache: CacheStore;
  private readonly routing: RoutingAdapter;
  private readonly realtime: RealtimeEmitter;
  private readonly logger?: Logger;

  constructor(options: {
    repos: Phase2Repositories;
    cache: CacheStore;
    routing: RoutingAdapter;
    realtime?: RealtimeEmitter;
    logger?: Logger;
  }) {
    this.repos = options.repos;
    this.cache = options.cache;
    this.routing = options.routing;
    this.realtime = options.realtime ?? new NoopRealtimeEmitter();
    this.logger = options.logger;
  }

  private async getRouteCoords(
    pickup: [number, number],
    dropoff: [number, number]
  ): Promise<{
    coordinates: [number, number][];
    source: 'osrm' | 'interpolated-fallback';
    durationMinutes: number;
  }> {
    if (this.routing.getRoutePolyline) {
      const poly = await this.routing.getRoutePolyline(pickup, dropoff);
      return {
        coordinates: poly.coordinates,
        source: poly.source,
        durationMinutes: poly.durationMinutes,
      };
    }
    const fallback = buildInterpolatedPolyline(pickup, dropoff);
    return {
      coordinates: fallback.coordinates,
      source: fallback.source,
      durationMinutes: fallback.durationMinutes,
    };
  }

  public async ingestLocationPingByUser(params: {
    organizationId: string;
    userId: string;
    input: LocationPingInput;
    now?: Date;
  }): Promise<DriverLiveLocationDto> {
    const now = params.now ?? new Date();
    const { input } = params;

    const driver = await this.repos.drivers.findByOrgAndUser(
      params.organizationId,
      params.userId
    );
    if (!driver) {
      throw new AppError({
        code: ERROR_CODES.DRIVER_NOT_FOUND,
        message: 'Driver profile not found in this organization',
      });
    }

    const pingTime = new Date(input.timestamp);
    if (Number.isNaN(pingTime.getTime())) {
      throw new AppError({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Invalid GPS timestamp',
      });
    }
    const ageMs = now.getTime() - pingTime.getTime();
    if (ageMs > GPS_MAX_STALE_MS) {
      throw new AppError({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Stale GPS ping rejected (timestamp is older than 2 minutes)',
      });
    }
    if (pingTime.getTime() - now.getTime() > GPS_MAX_FUTURE_MS) {
      throw new AppError({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'GPS ping timestamp cannot be in the future',
      });
    }

    // Teleportation guard against previous cached or DB position
    const cacheKey = `driver:loc:${driver.id}`;
    const prevCached = await this.cache.get<DriverLiveLocationDto>(cacheKey);
    const prevCoords: [number, number] | null = prevCached
      ? [prevCached.lng, prevCached.lat]
      : driver.lastLocationAt
        ? driver.currentLocation.coordinates
        : null;
    const prevTimeMs = prevCached
      ? new Date(prevCached.updatedAt).getTime()
      : driver.lastLocationAt?.getTime() ?? null;

    const nextCoords: [number, number] = [input.lng, input.lat];

    if (prevCoords && prevTimeMs !== null) {
      const deltaHours = (pingTime.getTime() - prevTimeMs) / 3_600_000;
      if (deltaHours > 0 && deltaHours <= 1 / 6) {
        const jumpKm = haversineDistanceKm(prevCoords, nextCoords);
        if (jumpKm >= GPS_TELEPORT_MIN_DIST_KM) {
          const impliedKmh = jumpKm / deltaHours;
          if (impliedKmh > GPS_MAX_SPEED_KMH) {
            this.logger?.warn(
              { driverId: driver.id, jumpKm: Number(jumpKm.toFixed(2)), impliedKmh: Math.round(impliedKmh) },
              'GPS teleportation anomaly rejected'
            );
            throw new AppError({
              code: ERROR_CODES.VALIDATION_ERROR,
              message: `GPS jump rejected (implied speed ${Math.round(impliedKmh)} km/h exceeds ${GPS_MAX_SPEED_KMH} km/h limit)`,
            });
          }
        }
      }
    }

    // Resolve active deliveries assigned to this driver for ETA & room fan-out
    const activePage = await this.repos.deliveries.listByScope({
      organizationId: params.organizationId,
      assignedDriverId: driver.id,
      page: 1,
      limit: 20,
    });
    const activeDeliveries = activePage.items.filter(
      (d: DeliveryRecord) => !TERMINAL_DELIVERY_STATUSES.has(d.deliveryStatus)
    );

    const focusDelivery =
      (input.deliveryId
        ? activeDeliveries.find((d) => d.id === input.deliveryId)
        : activeDeliveries[0]) ?? null;

    let etaMinutes: number | null = null;
    if (focusDelivery) {
      const goingToPickup =
        focusDelivery.deliveryStatus === 'ASSIGNED' ||
        focusDelivery.deliveryStatus === 'PICKUP_EN_ROUTE';
      const targetCoords = goingToPickup
        ? focusDelivery.pickup.location.coordinates
        : focusDelivery.dropoff.location.coordinates;
      etaMinutes = estimateEtaMinutes(nextCoords, targetCoords, input.speedKmh);
    }

    const dto: DriverLiveLocationDto = {
      driverId: driver.id,
      deliveryId: focusDelivery?.id ?? input.deliveryId ?? null,
      lat: Number(input.lat.toFixed(6)),
      lng: Number(input.lng.toFixed(6)),
      heading: Number(input.heading.toFixed(1)),
      speedKmh: Number(input.speedKmh.toFixed(1)),
      etaMinutes,
      updatedAt: pingTime.toISOString(),
    };

    // Always update live in-memory/Redis cache (10m TTL) & Driver current position
    await this.cache.set(cacheKey, dto, GPS_CACHE_TTL_MS);
    await this.repos.drivers.updateByOrgAndId(params.organizationId, driver.id, {
      currentLocation: { type: 'Point', coordinates: nextCoords },
      lastLocationAt: pingTime,
    });

    // Throttled history persistence: persist every >= 15s OR >= 50m displacement
    const latestHistory = await this.repos.locationHistory.findLatestByDriver(
      params.organizationId,
      driver.id
    );
    const shouldPersist =
      !latestHistory ||
      pingTime.getTime() - latestHistory.recordedAt.getTime() >=
        LOCATION_PERSIST_MIN_INTERVAL_MS ||
      haversineDistanceKm(latestHistory.location.coordinates, nextCoords) >=
        LOCATION_PERSIST_MIN_DISPLACEMENT_KM;

    if (shouldPersist) {
      await this.repos.locationHistory.append({
        organizationId: params.organizationId,
        driverId: driver.id,
        deliveryId: focusDelivery?.id ?? null,
        location: { type: 'Point', coordinates: nextCoords },
        heading: dto.heading,
        speedKmh: dto.speedKmh,
        recordedAt: pingTime,
        expiresAt: new Date(pingTime.getTime() + LOCATION_HISTORY_TTL_MS),
      });
    }

    this.realtime.emitDriverLocationUpdated({
      organizationId: params.organizationId,
      hubId: driver.hubId,
      location: dto,
      deliveries: activeDeliveries.map((d) => ({
        id: d.id,
        trackingToken: d.trackingToken,
      })),
    });

    return dto;
  }

  public async getDeliveryTracking(
    tenant: TenantContext,
    actorUserId: string,
    deliveryId: string
  ): Promise<DeliveryTrackingDetailDto> {
    const delivery = await this.repos.deliveries.findByOrgAndId(
      tenant.organizationId,
      deliveryId
    );
    if (!delivery) {
      throw new AppError({
        code: ERROR_CODES.DELIVERY_NOT_FOUND,
        message: 'Delivery not found',
      });
    }

    if (
      tenant.role === TENANT_ROLES.HUB_MANAGER &&
      !tenant.hubIds.includes(delivery.hubId)
    ) {
      throw new AppError({
        code: ERROR_CODES.HUB_SCOPE_DENIED,
        message: 'Delivery belongs to a hub outside your scope',
      });
    }
    if (
      tenant.role === TENANT_ROLES.CUSTOMER &&
      delivery.customerId !== actorUserId
    ) {
      throw new AppError({
        code: ERROR_CODES.FORBIDDEN_INSUFFICIENT_PERMISSION,
        message: 'You can only track your own deliveries',
      });
    }
    if (tenant.role === TENANT_ROLES.DELIVERY_PARTNER) {
      const driver = await this.repos.drivers.findByOrgAndUser(
        tenant.organizationId,
        actorUserId
      );
      if (!driver || delivery.assignedDriverId !== driver.id) {
        throw new AppError({
          code: ERROR_CODES.FORBIDDEN_INSUFFICIENT_PERMISSION,
          message: 'You can only track deliveries assigned to you',
        });
      }
    }

    const [route, history] = await Promise.all([
      this.getRouteCoords(
        delivery.pickup.location.coordinates,
        delivery.dropoff.location.coordinates
      ),
      this.repos.locationHistory.listByDelivery(
        tenant.organizationId,
        delivery.id,
        150
      ),
    ]);

    let latestLocation: DriverLiveLocationDto | null = null;
    if (delivery.assignedDriverId) {
      const cached = await this.cache.get<DriverLiveLocationDto>(
        `driver:loc:${delivery.assignedDriverId}`
      );
      if (cached) {
        latestLocation = cached;
      } else {
        const driver = await this.repos.drivers.findByOrgAndId(
          tenant.organizationId,
          delivery.assignedDriverId
        );
        if (driver) {
          latestLocation = {
            driverId: driver.id,
            deliveryId: delivery.id,
            lat: driver.currentLocation.coordinates[1],
            lng: driver.currentLocation.coordinates[0],
            heading: 0,
            speedKmh: 0,
            etaMinutes: route.durationMinutes,
            updatedAt: (driver.lastLocationAt ?? driver.updatedAt).toISOString(),
          };
        }
      }
    }

    const etaMinutes =
      latestLocation?.etaMinutes ??
      (latestLocation
        ? estimateEtaMinutes(
            [latestLocation.lng, latestLocation.lat],
            delivery.dropoff.location.coordinates,
            latestLocation.speedKmh
          )
        : delivery.pricing.estimatedMinutes);

    return {
      deliveryId: delivery.id,
      deliveryStatus: delivery.deliveryStatus,
      pickup: {
        address: delivery.pickup.address,
        coordinates: delivery.pickup.location.coordinates,
      },
      dropoff: {
        address: delivery.dropoff.address,
        coordinates: delivery.dropoff.location.coordinates,
      },
      routePolyline: route.coordinates,
      routeSource: route.source,
      latestLocation,
      etaMinutes,
      trail: history.map((h) => ({
        lat: h.location.coordinates[1],
        lng: h.location.coordinates[0],
        heading: h.heading,
        speedKmh: h.speedKmh,
        recordedAt: h.recordedAt.toISOString(),
      })),
    };
  }

  public async getPublicTrackingRoute(
    trackingToken: string
  ): Promise<PublicTrackingRouteDto> {
    const delivery = await this.repos.deliveries.findByTrackingToken(trackingToken);
    if (!delivery) {
      throw new AppError({
        code: ERROR_CODES.DELIVERY_NOT_FOUND,
        message: 'Tracking link not found',
      });
    }

    const [route, history] = await Promise.all([
      this.getRouteCoords(
        delivery.pickup.location.coordinates,
        delivery.dropoff.location.coordinates
      ),
      this.repos.locationHistory.listRecentByDeliveryPublic(delivery.id, 100),
    ]);

    let latestLocation: PublicTrackingRouteDto['latestLocation'] = null;
    if (delivery.assignedDriverId) {
      const cached = await this.cache.get<DriverLiveLocationDto>(
        `driver:loc:${delivery.assignedDriverId}`
      );
      if (cached) {
        latestLocation = {
          lat: cached.lat,
          lng: cached.lng,
          heading: cached.heading,
          speedKmh: cached.speedKmh,
          etaMinutes: cached.etaMinutes ?? route.durationMinutes,
          updatedAt: cached.updatedAt,
        };
      } else {
        const driver = await this.repos.drivers.findByOrgAndId(
          delivery.organizationId,
          delivery.assignedDriverId
        );
        if (driver) {
          latestLocation = {
            lat: driver.currentLocation.coordinates[1],
            lng: driver.currentLocation.coordinates[0],
            heading: 0,
            speedKmh: 0,
            etaMinutes: delivery.pricing.estimatedMinutes,
            updatedAt: (driver.lastLocationAt ?? driver.updatedAt).toISOString(),
          };
        }
      }
    }

    return {
      routePolyline: route.coordinates,
      routeSource: route.source,
      latestLocation,
      trail: history.map((h) => ({
        lat: h.location.coordinates[1],
        lng: h.location.coordinates[0],
      })),
    };
  }
}
