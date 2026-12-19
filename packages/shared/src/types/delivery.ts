import type {
  AssignmentStatus,
  DeliveryStatus,
  IntakeChannel,
  PaymentStatus,
} from '../state-machines/index.js';
import type { EntityId, GeoPoint, ISODateString } from './common.js';
import type { VehicleType } from './fleet.js';

export const PACKAGE_PRIORITIES = {
  STANDARD: 'STANDARD',
  EXPRESS: 'EXPRESS',
} as const;

export type PackagePriority =
  (typeof PACKAGE_PRIORITIES)[keyof typeof PACKAGE_PRIORITIES];

export const PAYMENT_METHODS = {
  PREPAID: 'PREPAID',
  COD: 'COD',
} as const;

export type PaymentMethod =
  (typeof PAYMENT_METHODS)[keyof typeof PAYMENT_METHODS];

export const FAILURE_REASON_CODES = {
  CUSTOMER_UNAVAILABLE: 'CUSTOMER_UNAVAILABLE',
  WRONG_ADDRESS: 'WRONG_ADDRESS',
  REFUSED: 'REFUSED',
  DAMAGED: 'DAMAGED',
  OTHER: 'OTHER',
} as const;

export type FailureReasonCode =
  (typeof FAILURE_REASON_CODES)[keyof typeof FAILURE_REASON_CODES];

export interface DeliveryContactPoint {
  address: string;
  contactName: string;
  contactPhone: string;
  contactEmail?: string | null;
  location: GeoPoint;
}

export interface PackageSpec {
  description: string;
  weightKg: number;
  priority: PackagePriority;
}

export interface DeliveryPricing {
  baseMinor: number;
  distanceMinor: number;
  totalMinor: number;
  currency: string;
  distanceKm: number;
  estimatedMinutes: number;
}

export interface StatusHistoryEntry {
  from: DeliveryStatus | null;
  to: DeliveryStatus;
  actorId: EntityId | null;
  actorRole: string;
  reason?: string | null;
  timestamp: ISODateString;
}

export interface DeliveryRating {
  score: number;
  comment: string;
  ratedAt: ISODateString;
}

export interface DeliveryDto {
  id: EntityId;
  organizationId: EntityId;
  hubId: EntityId;
  zoneId: EntityId | null;
  customerId: EntityId | null;
  intakeChannel: IntakeChannel;
  trackingToken: string;
  externalReferenceId?: string;
  pickup: DeliveryContactPoint;
  dropoff: DeliveryContactPoint;
  package: PackageSpec;
  pricing: DeliveryPricing;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  deliveryStatus: DeliveryStatus;
  assignedDriverId: EntityId | null;
  slaDeadlineAt: ISODateString;
  deliveredAt: ISODateString | null;
  statusHistory: StatusHistoryEntry[];
  rating: DeliveryRating | null;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/**
 * Customer-facing delivery order projection (for authenticated Customer Portal).
 * Distinct from e-commerce carts/inventories (explicitly excluded from DispatchOS).
 */
export interface CustomerOrderDto {
  id: EntityId;
  organizationId: EntityId;
  trackingToken: string;
  pickup: DeliveryContactPoint;
  dropoff: DeliveryContactPoint;
  package: PackageSpec;
  pricing: DeliveryPricing;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  deliveryStatus: DeliveryStatus;
  slaDeadlineAt: ISODateString;
  deliveredAt: ISODateString | null;
  statusHistory: Array<{
    from: DeliveryStatus | null;
    to: DeliveryStatus;
    timestamp: ISODateString;
    reason?: string | null;
  }>;
  rating: DeliveryRating | null;
  createdAt: ISODateString;
}

/**
 * Strictly sanitized DTO returned by public GET /api/v1/track/:trackingToken.
 * NEVER exposes OTP, customer email/internal IDs, or internal organization identifiers.
 */
export interface PublicTrackingDto {
  trackingToken: string;
  organizationName: string;
  deliveryStatus: DeliveryStatus;
  pickupSummary: {
    address: string;
    location: GeoPoint;
  };
  dropoffSummary: {
    address: string;
    location: GeoPoint;
  };
  estimatedMinutes: number;
  slaDeadlineAt: ISODateString;
  deliveredAt: ISODateString | null;
  driverSummary: {
    firstName: string;
    vehicleType: VehicleType | null;
    maskedPhone: string | null;
    currentLocation: GeoPoint | null;
  } | null;
  timeline: Array<{
    status: DeliveryStatus;
    timestamp: ISODateString;
  }>;
}

export const DISPATCH_ASSIGNED_BY = {
  AUTO: 'AUTO',
  MANUAL: 'MANUAL',
} as const;

export type DispatchAssignedBy =
  (typeof DISPATCH_ASSIGNED_BY)[keyof typeof DISPATCH_ASSIGNED_BY];

export interface DispatchScoreBreakdown {
  proximity: number;
  workload: number;
  capacity: number;
  zone: number;
  reliability: number;
  total: number;
}

export interface DeliveryAssignmentDto {
  id: EntityId;
  organizationId: EntityId;
  deliveryId: EntityId;
  driverId: EntityId;
  assignedBy: DispatchAssignedBy;
  assignedByUserId: EntityId | null;
  scoreBreakdown: DispatchScoreBreakdown | null;
  status: AssignmentStatus;
  attemptNumber: number;
  offeredAt: ISODateString;
  expiresAt: ISODateString;
  respondedAt: ISODateString | null;
  rejectionReason: string | null;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export interface DeliveryProofSummaryDto {
  id: EntityId;
  organizationId: EntityId;
  deliveryId: EntityId;
  driverId: EntityId;
  otpExpiresAt: ISODateString;
  otpAttempts: number;
  otpVerifiedAt: ISODateString | null;
  isOverridden: boolean;
  photoUrl: string | null;
  signatureUrl: string | null;
  verifiedLocation: GeoPoint | null;
  dropoffDistanceMeters: number | null;
  failureReason: FailureReasonCode | null;
  notes: string | null;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export interface DriverLiveLocationDto {
  driverId: EntityId;
  deliveryId: EntityId | null;
  lat: number;
  lng: number;
  heading: number;
  speedKmh: number;
  etaMinutes?: number | null;
  updatedAt: ISODateString;
}
