import type { EntityId, GeoPoint, GeoPolygon, ISODateString } from './common.js';
import type { MembershipStatus } from './organization.js';

export interface HubDto {
  id: EntityId;
  organizationId: EntityId;
  name: string;
  code: string;
  address: string;
  location: GeoPoint;
  serviceRadiusKm: number;
  isActive: boolean;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export interface DeliveryZoneDto {
  id: EntityId;
  organizationId: EntityId;
  hubId: EntityId;
  name: string;
  geometry: GeoPolygon;
  baseFeeMinor: number;
  perKmFeeMinor: number;
  slaMinutes: number;
  isActive: boolean;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export const VEHICLE_TYPES = {
  BIKE: 'BIKE',
  SCOOTER: 'SCOOTER',
  CAR: 'CAR',
  VAN: 'VAN',
} as const;

export type VehicleType = (typeof VEHICLE_TYPES)[keyof typeof VEHICLE_TYPES];

export const VEHICLE_STATUSES = {
  ACTIVE: 'ACTIVE',
  MAINTENANCE: 'MAINTENANCE',
  RETIRED: 'RETIRED',
} as const;

export type VehicleStatus =
  (typeof VEHICLE_STATUSES)[keyof typeof VEHICLE_STATUSES];

export interface VehicleDto {
  id: EntityId;
  organizationId: EntityId;
  plateNumber: string;
  type: VehicleType;
  maxWeightKg: number;
  maxVolumeLiters: number;
  status: VehicleStatus;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export const DRIVER_AVAILABILITY_STATUSES = {
  OFFLINE: 'OFFLINE',
  AVAILABLE: 'AVAILABLE',
  ON_BREAK: 'ON_BREAK',
} as const;

export type DriverAvailabilityStatus =
  (typeof DRIVER_AVAILABILITY_STATUSES)[keyof typeof DRIVER_AVAILABILITY_STATUSES];

export interface DriverDto {
  id: EntityId;
  organizationId: EntityId;
  userId: EntityId;
  hubId: EntityId;
  vehicleId: EntityId | null;
  isVerified: boolean;
  availabilityStatus: DriverAvailabilityStatus;
  currentLocation: GeoPoint;
  lastLocationAt: ISODateString | null;
  activeDeliveryCount: number;
  pendingOfferCount: number;
  maxConcurrentDeliveries: number;
  reliabilityScore: number;
  totalDeliveries: number;
  user?: {
    id: EntityId;
    name: string;
    email: string;
    phone: string;
    isActive: boolean;
  };
  hubName?: string;
  vehiclePlate?: string | null;
  membershipStatus?: MembershipStatus;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export interface ZoneLookupResultDto {
  matched: boolean;
  point: GeoPoint;
  zone: DeliveryZoneDto | null;
  hub: HubDto | null;
}
