import type { CacheStore } from '../infra/index.js';

export interface GeocodeResult {
  label: string;
  lat: number;
  lng: number;
}

export interface GeocodingAdapter {
  search(query: string): Promise<GeocodeResult[]>;
  reverse(lat: number, lng: number): Promise<GeocodeResult | null>;
}

const GEOCODE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export class NominatimGeocodingAdapter implements GeocodingAdapter {
  private readonly baseUrl: string;
  private readonly userAgent: string;
  private readonly cache?: CacheStore;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private lastRequestAt = 0;

  constructor(options: {
    baseUrl: string;
    userAgent: string;
    cache?: CacheStore;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
  }) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.userAgent = options.userAgent;
    this.cache = options.cache;
    this.timeoutMs = options.timeoutMs ?? 4000;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private async respectRateLimit(): Promise<void> {
    const now = Date.now();
    const waitMs = 1000 - (now - this.lastRequestAt);
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(waitMs, 1000)));
    }
    this.lastRequestAt = Date.now();
  }

  public async search(query: string): Promise<GeocodeResult[]> {
    const trimmed = query.trim();
    if (trimmed.length < 3) return [];
    const cacheKey = `geo:search:${trimmed.toLowerCase()}`;
    if (this.cache) {
      const cached = await this.cache.get<GeocodeResult[]>(cacheKey);
      if (cached) return cached;
    }

    try {
      await this.respectRateLimit();
      const url = `${this.baseUrl}/search?format=json&limit=5&q=${encodeURIComponent(trimmed)}`;
      const response = await this.fetchImpl(url, {
        signal: AbortSignal.timeout(this.timeoutMs),
        headers: {
          Accept: 'application/json',
          'User-Agent': this.userAgent,
        },
      });
      if (!response.ok) return [];
      const raw = (await response.json()) as Array<{
        display_name?: string;
        lat?: string;
        lon?: string;
      }>;
      const results: GeocodeResult[] = raw
        .map((item) => ({
          label: item.display_name ?? '',
          lat: Number(item.lat),
          lng: Number(item.lon),
        }))
        .filter(
          (item) =>
            item.label.length > 0 &&
            Number.isFinite(item.lat) &&
            Number.isFinite(item.lng)
        );
      if (this.cache) {
        await this.cache.set(cacheKey, results, GEOCODE_CACHE_TTL_MS);
      }
      return results;
    } catch {
      return [];
    }
  }

  public async reverse(lat: number, lng: number): Promise<GeocodeResult | null> {
    const cacheKey = `geo:rev:${lat.toFixed(4)},${lng.toFixed(4)}`;
    if (this.cache) {
      const cached = await this.cache.get<GeocodeResult>(cacheKey);
      if (cached) return cached;
    }

    try {
      await this.respectRateLimit();
      const url = `${this.baseUrl}/reverse?format=json&lat=${lat}&lon=${lng}`;
      const response = await this.fetchImpl(url, {
        signal: AbortSignal.timeout(this.timeoutMs),
        headers: {
          Accept: 'application/json',
          'User-Agent': this.userAgent,
        },
      });
      if (!response.ok) return null;
      const raw = (await response.json()) as {
        display_name?: string;
        lat?: string;
        lon?: string;
      };
      if (!raw.display_name) return null;
      const result: GeocodeResult = {
        label: raw.display_name,
        lat: Number.isFinite(Number(raw.lat)) ? Number(raw.lat) : lat,
        lng: Number.isFinite(Number(raw.lon)) ? Number(raw.lon) : lng,
      };
      if (this.cache) {
        await this.cache.set(cacheKey, result, GEOCODE_CACHE_TTL_MS);
      }
      return result;
    } catch {
      return null;
    }
  }
}
