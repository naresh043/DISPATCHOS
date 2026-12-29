import { describe, expect, it } from 'vitest';
import {
  closePolygonRing,
  computeBearingDegrees,
  haversineDistanceKm,
  interpolateRoutePolyline,
  isPointInPolygon,
  validatePolygonRing,
  type GeoPolygon,
} from '../src/index.js';

describe('@dispatchos/shared — Geospatial Helpers', () => {
  const square: GeoPolygon = {
    type: 'Polygon',
    coordinates: [
      [
        [77.6, 12.95],
        [77.65, 12.95],
        [77.65, 13.0],
        [77.6, 13.0],
        [77.6, 12.95],
      ],
    ],
  };

  it('computes accurate Haversine distance between coordinates', () => {
    const dist = haversineDistanceKm([77.6408, 12.9784], [77.6245, 12.9352]);
    expect(dist).toBeGreaterThan(4.5);
    expect(dist).toBeLessThan(6.0);
    expect(haversineDistanceKm([77.6, 12.9], [77.6, 12.9])).toBe(0);
  });

  it('detects points inside, outside, on boundary, and inside holes', () => {
    expect(isPointInPolygon([77.625, 12.975], square)).toBe(true);
    expect(isPointInPolygon([77.7, 12.975], square)).toBe(false);
    expect(isPointInPolygon([77.6, 12.975], square)).toBe(true);

    const donut: GeoPolygon = {
      type: 'Polygon',
      coordinates: [
        square.coordinates[0]!,
        [
          [77.62, 12.97],
          [77.63, 12.97],
          [77.63, 12.98],
          [77.62, 12.98],
          [77.62, 12.97],
        ],
      ],
    };
    expect(isPointInPolygon([77.625, 12.975], donut)).toBe(false);
    expect(isPointInPolygon([77.61, 12.96], donut)).toBe(true);
  });

  it('closes open polygon rings without duplicating already-closed rings', () => {
    const closed = closePolygonRing([
      [77.6, 12.9],
      [77.7, 12.9],
      [77.7, 13.0],
    ]);
    expect(closed).toHaveLength(4);
    expect(closed[3]).toEqual([77.6, 12.9]);
    expect(closePolygonRing(closed)).toHaveLength(4);
  });

  it('computes compass bearings and curved fallback route polylines accurately', () => {
    expect(computeBearingDegrees([77.6, 12.9], [77.6, 13.0])).toBeCloseTo(0, 0);
    expect(computeBearingDegrees([77.6, 12.9], [77.7, 12.9])).toBeCloseTo(90, 0);
    expect(computeBearingDegrees([77.6, 12.9], [77.6, 12.8])).toBeCloseTo(180, 0);

    const line = interpolateRoutePolyline([77.6408, 12.9784], [77.6245, 12.9352], 10);
    expect(line).toHaveLength(11);
    expect(line[0]).toEqual([77.6408, 12.9784]);
    expect(line[10]).toEqual([77.6245, 12.9352]);
  });

  it('validates polygon rings against duplicate vertices, collinearity, and self-intersections', () => {
    expect(validatePolygonRing(square.coordinates[0]!)).toEqual({ valid: true });

    // Reproduces MongoServerError 16755 (duplicate vertices 0 and 2)
    const duplicateRing: [number, number][] = [
      [77.618343, 13.066241],
      [77.489464, 13.034146],
      [77.618343, 13.066241],
      [77.645591, 12.974338],
      [77.618343, 13.066241],
    ];
    const dupCheck = validatePolygonRing(duplicateRing);
    expect(dupCheck.valid).toBe(false);
    if (!dupCheck.valid) {
      expect(dupCheck.reason).toMatch(/Duplicate boundary points/i);
    }

    // Bowtie self-intersection
    const bowtie: [number, number][] = [
      [77.6, 12.9],
      [77.7, 13.0],
      [77.7, 12.9],
      [77.6, 13.0],
      [77.6, 12.9],
    ];
    expect(validatePolygonRing(bowtie).valid).toBe(false);

    // Zero-area collinear points
    const collinear: [number, number][] = [
      [77.6, 12.9],
      [77.65, 12.9],
      [77.7, 12.9],
      [77.6, 12.9],
    ];
    expect(validatePolygonRing(collinear).valid).toBe(false);
  });
});
