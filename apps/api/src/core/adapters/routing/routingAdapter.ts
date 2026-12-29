import { haversineDistanceKm, interpolateRoutePolyline } from '@dispatchos/shared';
import type { CacheStore } from '../infra/index.js';

export interface RouteEstimate {
  distanceKm: number;
  durationMinutes: number;
  source: 'osrm' | 'haversine-fallback';
}

export interface RoutePolyline {
  /** GeoJSON order: [lng, lat][] */
  coordinates: [number, number][];
  distanceKm: number;
  durationMinutes: number;
  source: 'osrm' | 'interpolated-fallback';
}

export interface RoutingAdapter {
  getRoute(
    pickup: [number, number],
    dropoff: [number, number]
  ): Promise<RouteEstimate>;
  getRoutePolyline?(
    pickup: [number, number],
    dropoff: [number, number]
  ): Promise<RoutePolyline>;
}

const URBAN_ROAD_FACTOR = 1.3;
const FALLBACK_URBAN_SPEED_KMH = 28;
const ROUTE_CACHE_TTL_MS = 10 * 60 * 1000;
const POLYLINE_CACHE_TTL_MS = 15 * 60 * 1000;

export function computeHaversineEstimate(
  pickup: [number, number],
  dropoff: [number, number]
): RouteEstimate {
  const straightKm = haversineDistanceKm(pickup, dropoff);
  const distanceKm = Math.max(0.2, Number((straightKm * URBAN_ROAD_FACTOR).toFixed(2)));
  const durationMinutes = Math.max(
    8,
    Math.ceil((distanceKm / FALLBACK_URBAN_SPEED_KMH) * 60) + 5
  );
  return {
    distanceKm,
    durationMinutes,
    source: 'haversine-fallback',
  };
}

export function buildInterpolatedPolyline(
  pickup: [number, number],
  dropoff: [number, number]
): RoutePolyline {
  const est = computeHaversineEstimate(pickup, dropoff);
  return {
    coordinates: interpolateRoutePolyline(pickup, dropoff, 20),
    distanceKm: est.distanceKm,
    durationMinutes: est.durationMinutes,
    source: 'interpolated-fallback',
  };
}

export class OsrmRoutingAdapter implements RoutingAdapter {
  private readonly baseUrl: string;
  private readonly cache?: CacheStore;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: {
    baseUrl: string;
    cache?: CacheStore;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
  }) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.cache = options.cache;
    this.timeoutMs = options.timeoutMs ?? 3000;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  public async getRoute(
    pickup: [number, number],
    dropoff: [number, number]
  ): Promise<RouteEstimate> {
    const cacheKey = `route:${pickup[0].toFixed(4)},${pickup[1].toFixed(4)}:${dropoff[0].toFixed(4)},${dropoff[1].toFixed(4)}`;
    if (this.cache) {
      const cached = await this.cache.get<RouteEstimate>(cacheKey);
      if (cached) return cached;
    }

    try {
      const url = `${this.baseUrl}/route/v1/driving/${pickup[0]},${pickup[1]};${dropoff[0]},${dropoff[1]}?overview=false`;
      const response = await this.fetchImpl(url, {
        signal: AbortSignal.timeout(this.timeoutMs),
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        return computeHaversineEstimate(pickup, dropoff);
      }
      const data = (await response.json()) as {
        code?: string;
        routes?: Array<{ distance?: number; duration?: number }>;
      };
      const route = data.routes?.[0];
      if (
        data.code !== 'Ok' ||
        !route ||
        typeof route.distance !== 'number' ||
        typeof route.duration !== 'number'
      ) {
        return computeHaversineEstimate(pickup, dropoff);
      }

      const estimate: RouteEstimate = {
        distanceKm: Math.max(0.2, Number((route.distance / 1000).toFixed(2))),
        durationMinutes: Math.max(8, Math.ceil(route.duration / 60) + 5),
        source: 'osrm',
      };
      if (this.cache) {
        await this.cache.set(cacheKey, estimate, ROUTE_CACHE_TTL_MS);
      }
      return estimate;
    } catch {
      return computeHaversineEstimate(pickup, dropoff);
    }
  }

  public async getRoutePolyline(
    pickup: [number, number],
    dropoff: [number, number]
  ): Promise<RoutePolyline> {
    const cacheKey = `polyline:${pickup[0].toFixed(4)},${pickup[1].toFixed(4)}:${dropoff[0].toFixed(4)},${dropoff[1].toFixed(4)}`;
    if (this.cache) {
      const cached = await this.cache.get<RoutePolyline>(cacheKey);
      if (cached) return cached;
    }

    try {
      const url = `${this.baseUrl}/route/v1/driving/${pickup[0]},${pickup[1]};${dropoff[0]},${dropoff[1]}?overview=full&geometries=geojson`;
      const response = await this.fetchImpl(url, {
        signal: AbortSignal.timeout(this.timeoutMs),
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        return buildInterpolatedPolyline(pickup, dropoff);
      }
      const data = (await response.json()) as {
        code?: string;
        routes?: Array<{
          distance?: number;
          duration?: number;
          geometry?: { type?: string; coordinates?: [number, number][] };
        }>;
      };
      const route = data.routes?.[0];
      const coords = route?.geometry?.coordinates;
      if (
        data.code !== 'Ok' ||
        !route ||
        !coords ||
        coords.length < 2 ||
        typeof route.distance !== 'number' ||
        typeof route.duration !== 'number'
      ) {
        return buildInterpolatedPolyline(pickup, dropoff);
      }

      const result: RoutePolyline = {
        coordinates: coords.map(([lng, lat]) => [Number(lng.toFixed(6)), Number(lat.toFixed(6))]),
        distanceKm: Math.max(0.2, Number((route.distance / 1000).toFixed(2))),
        durationMinutes: Math.max(8, Math.ceil(route.duration / 60) + 5),
        source: 'osrm',
      };
      if (this.cache) {
        await this.cache.set(cacheKey, result, POLYLINE_CACHE_TTL_MS);
      }
      return result;
    } catch {
      return buildInterpolatedPolyline(pickup, dropoff);
    }
  }
}
