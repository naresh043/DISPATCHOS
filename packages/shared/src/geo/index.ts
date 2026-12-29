import type { GeoPolygon } from '../types/common.js';

const EARTH_RADIUS_KM = 6371;

/**
 * Calculates great-circle distance in kilometers between two [lng, lat] pairs.
 */
export function haversineDistanceKm(
  a: [number, number],
  b: [number, number]
): number {
  const [lng1, lat1] = a;
  const [lng2, lat2] = b;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Tests whether a [lng, lat] coordinate lies on a line segment [a, b].
 */
function isPointOnSegment(
  point: [number, number],
  a: [number, number],
  b: [number, number]
): boolean {
  const [px, py] = point;
  const [ax, ay] = a;
  const [bx, by] = b;
  const lenSq = (bx - ax) * (bx - ax) + (by - ay) * (by - ay);
  if (lenSq === 0) {
    return Math.abs(px - ax) <= 1e-10 && Math.abs(py - ay) <= 1e-10;
  }
  const cross = (py - ay) * (bx - ax) - (px - ax) * (by - ay);
  if (Math.abs(cross) > 1e-10) return false;
  const dot = (px - ax) * (bx - ax) + (py - ay) * (by - ay);
  if (dot < -1e-10) return false;
  return dot <= lenSq + 1e-10;
}

/**
 * Ray-casting point-in-ring test for GeoJSON linear rings ([lng, lat][]).
 */
function isPointInRing(
  point: [number, number],
  ring: readonly [number, number][]
): boolean {
  const [px, py] = point;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const curr = ring[i];
    const prev = ring[j];
    if (!curr || !prev) continue;
    if (isPointOnSegment(point, prev, curr)) return true;

    const [xi, yi] = curr;
    const [xj, yj] = prev;
    const intersects =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi + Number.EPSILON) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/**
 * Tests whether a [lng, lat] point lies inside a GeoJSON Polygon (outer ring
 * minus any inner hole rings).
 */
export function isPointInPolygon(
  point: [number, number],
  polygon: GeoPolygon
): boolean {
  const outer = polygon.coordinates[0];
  if (!outer || outer.length < 4) return false;
  if (!isPointInRing(point, outer)) return false;
  for (let i = 1; i < polygon.coordinates.length; i++) {
    const hole = polygon.coordinates[i];
    if (hole && isPointInRing(point, hole)) return false;
  }
  return true;
}

/**
 * Closes a polygon ring if the caller has not already repeated the first vertex.
 */
export function closePolygonRing(
  vertices: readonly [number, number][]
): [number, number][] {
  const first = vertices[0];
  const last = vertices[vertices.length - 1];
  if (!first || !last) return [...vertices];
  if (first[0] === last[0] && first[1] === last[1]) {
    return [...vertices];
  }
  return [...vertices, [first[0], first[1]]];
}

/**
 * Calculates initial compass bearing in degrees [0, 360) from point a to point b ([lng, lat]).
 */
export function computeBearingDegrees(
  from: [number, number],
  to: [number, number]
): number {
  const [lng1, lat1] = from;
  const [lng2, lat2] = to;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const dLng = toRad(lng2 - lng1);
  const y = Math.sin(dLng) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLng);
  if (y === 0 && x === 0) return 0;
  return Number((((toDeg(Math.atan2(y, x)) % 360) + 360) % 360).toFixed(1));
}

/**
 * Generates a gentle curved fallback route polyline ([lng, lat][]) when OSRM is unavailable.
 */
export function interpolateRoutePolyline(
  from: [number, number],
  to: [number, number],
  segments = 18
): [number, number][] {
  const [lng1, lat1] = from;
  const [lng2, lat2] = to;
  const dLng = lng2 - lng1;
  const dLat = lat2 - lat1;
  // Subtle perpendicular offset so urban fallback route looks realistic instead of a laser ruler
  const perpLng = -dLat * 0.08;
  const perpLat = dLng * 0.08;
  const points: [number, number][] = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const arc = Math.sin(Math.PI * t);
    points.push([
      Number((lng1 + dLng * t + perpLng * arc).toFixed(6)),
      Number((lat1 + dLat * t + perpLat * arc).toFixed(6)),
    ]);
  }
  return points;
}
