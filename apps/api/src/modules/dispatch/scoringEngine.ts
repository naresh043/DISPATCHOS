import {
  DRIVER_AVAILABILITY_STATUSES,
  VEHICLE_STATUSES,
  haversineDistanceKm,
  type DispatchScoreBreakdown,
} from '@dispatchos/shared';
import type {
  DeliveryRecord,
  DriverRecord,
  VehicleRecord,
} from '../../core/db/repositories/types.js';

export interface ScoredCandidate {
  driver: DriverRecord;
  vehicle: VehicleRecord | null;
  distanceKm: number;
  scoreBreakdown: DispatchScoreBreakdown;
}

const MAX_PROXIMITY_KM = 20;
const UNASSIGNED_VEHICLE_MAX_KG = 3;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function round3(value: number): number {
  return Number(value.toFixed(3));
}

/**
 * Deterministic candidate scoring in [0, 1] per DispatchOS PRD §6.3:
 * Score = 0.40 * D + 0.25 * W + 0.15 * C + 0.10 * Z + 0.10 * R
 */
export function scoreDispatchCandidate(params: {
  delivery: DeliveryRecord;
  driver: DriverRecord;
  vehicle: VehicleRecord | null;
}): ScoredCandidate | null {
  const { delivery, driver, vehicle } = params;

  if (!driver.isVerified) return null;
  if (driver.availabilityStatus !== DRIVER_AVAILABILITY_STATUSES.AVAILABLE) {
    return null;
  }

  const currentLoad = driver.activeDeliveryCount + driver.pendingOfferCount;
  if (currentLoad >= driver.maxConcurrentDeliveries) return null;

  // Capacity check & fit score (C)
  let capacity = 0;
  if (vehicle) {
    if (vehicle.status !== VEHICLE_STATUSES.ACTIVE) return null;
    if (vehicle.maxWeightKg < delivery.package.weightKg) return null;
    // Prefer right-sized vehicles slightly (e.g. scooter for 1kg parcel vs van)
    const utilization = delivery.package.weightKg / vehicle.maxWeightKg;
    capacity = clamp01(0.75 + 0.25 * utilization);
  } else {
    if (delivery.package.weightKg > UNASSIGNED_VEHICLE_MAX_KG) return null;
    capacity = 0.5;
  }

  // Proximity score (D)
  const distanceKm = Number(
    haversineDistanceKm(
      driver.currentLocation.coordinates,
      delivery.pickup.location.coordinates
    ).toFixed(2)
  );
  const proximity = clamp01(1 - distanceKm / MAX_PROXIMITY_KM);

  // Workload capacity score (W)
  const workload = clamp01(1 - currentLoad / driver.maxConcurrentDeliveries);

  // Hub/zone affinity score (Z)
  const zone = driver.hubId === delivery.hubId ? 1.0 : 0.5;

  // Reliability score (R)
  const reliability = clamp01(driver.reliabilityScore);

  const total = round3(
    0.4 * proximity +
      0.25 * workload +
      0.15 * capacity +
      0.1 * zone +
      0.1 * reliability
  );

  return {
    driver,
    vehicle,
    distanceKm,
    scoreBreakdown: {
      proximity: round3(proximity),
      workload: round3(workload),
      capacity: round3(capacity),
      zone: round3(zone),
      reliability: round3(reliability),
      total,
    },
  };
}

export function rankDispatchCandidates(params: {
  delivery: DeliveryRecord;
  drivers: DriverRecord[];
  vehiclesById: Map<string, VehicleRecord>;
  excludedDriverIds?: Set<string>;
  activeMemberUserIds?: Set<string>;
}): ScoredCandidate[] {
  const scored: ScoredCandidate[] = [];

  for (const driver of params.drivers) {
    if (params.excludedDriverIds?.has(driver.id)) continue;
    if (
      params.activeMemberUserIds &&
      !params.activeMemberUserIds.has(driver.userId)
    ) {
      continue;
    }
    const vehicle = driver.vehicleId
      ? params.vehiclesById.get(driver.vehicleId) ?? null
      : null;
    const candidate = scoreDispatchCandidate({
      delivery: params.delivery,
      driver,
      vehicle,
    });
    if (candidate) {
      scored.push(candidate);
    }
  }

  // Deterministic ranking: highest total score -> nearest distance -> lexical driver id
  scored.sort((a, b) => {
    if (b.scoreBreakdown.total !== a.scoreBreakdown.total) {
      return b.scoreBreakdown.total - a.scoreBreakdown.total;
    }
    if (a.distanceKm !== b.distanceKm) {
      return a.distanceKm - b.distanceKm;
    }
    return a.driver.id.localeCompare(b.driver.id);
  });

  return scored;
}
