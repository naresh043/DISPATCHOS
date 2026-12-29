import type {
  AuditLogDto,
  CustomerOrderDto,
  DeliveryAssignmentDto,
  DeliveryDto,
  DeliveryProofSummaryDto,
  DeliveryZoneDto,
  DriverDto,
  HubDto,
  MembershipDto,
  MembershipStatus,
  OrganizationDto,
  OrganizationSummaryDto,
  PublicTrackingDto,
  UserDto,
  VehicleDto,
  VehicleType,
} from '@dispatchos/shared';
import { maskPhoneNumber } from '../utils/crypto.js';
import type {
  ApiKeyRecord,
  AuditLogRecord,
  DeliveryAssignmentRecord,
  DeliveryProofRecord,
  DeliveryRecord,
  DeliveryZoneRecord,
  DriverRecord,
  HubRecord,
  MembershipRecord,
  OrganizationRecord,
  UserRecord,
  VehicleRecord,
} from './repositories/types.js';

export function splitFullName(fullName: string): {
  firstName: string;
  lastName: string;
} {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const firstName = parts[0] ?? 'User';
  const lastName = parts.slice(1).join(' ');
  return { firstName, lastName };
}

export function slugifyOrganizationName(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug.length >= 2 ? slug : `org-${Date.now().toString(36)}`;
}

export function toUserDto(user: UserRecord): UserDto {
  const name = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    name: name || user.firstName,
    phone: user.phoneNumber,
    avatarUrl: user.avatarUrl,
    isEmailVerified: user.isEmailVerified,
    isActive: user.isActive,
    globalRole: user.globalRole,
    status: user.isActive ? 'ACTIVE' : 'SUSPENDED',
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    passwordChangedAt: user.passwordChangedAt
      ? user.passwordChangedAt.toISOString()
      : null,
    savedAddresses: user.savedAddresses,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export function toOrganizationDto(org: OrganizationRecord): OrganizationDto {
  return {
    id: org.id,
    name: org.name,
    slug: org.slug,
    organizationType: org.organizationType,
    ownerId: org.ownerId,
    contactEmail: org.contactEmail,
    phoneNumber: org.phoneNumber,
    address: org.address,
    status: org.status,
    settings: org.settings,
    createdAt: org.createdAt.toISOString(),
    updatedAt: org.updatedAt.toISOString(),
  };
}

export function toOrganizationSummaryDto(
  org: OrganizationRecord,
  membership: MembershipRecord
): OrganizationSummaryDto {
  return {
    id: org.id,
    name: org.name,
    slug: org.slug,
    status: org.status,
    role: membership.role,
    membershipStatus: membership.status,
    hubIds: membership.hubIds,
  };
}

export function toMembershipDto(
  membership: MembershipRecord,
  user?: UserRecord | null
): MembershipDto {
  return {
    id: membership.id,
    organizationId: membership.organizationId,
    userId: membership.userId,
    role: membership.role,
    hubIds: membership.hubIds,
    status: membership.status,
    inviteEmail: membership.inviteEmail,
    invitedBy: membership.invitedBy,
    joinedAt: membership.joinedAt ? membership.joinedAt.toISOString() : null,
    ...(user
      ? {
          user: {
            id: user.id,
            name: [user.firstName, user.lastName].filter(Boolean).join(' ').trim(),
            email: user.email,
            phone: user.phoneNumber,
          },
        }
      : {}),
    createdAt: membership.createdAt.toISOString(),
    updatedAt: membership.updatedAt.toISOString(),
  };
}

export function toAuditLogDto(entry: AuditLogRecord): AuditLogDto {
  return {
    id: entry.id,
    organizationId: entry.organizationId,
    actorUserId: entry.actorUserId,
    actorRole: entry.actorRole,
    action: entry.action,
    resourceType: entry.resourceType,
    resourceId: entry.resourceId,
    metadata: entry.metadata,
    ipAddress: entry.ipAddress,
    userAgent: entry.userAgent,
    requestId: entry.requestId,
    createdAt: entry.createdAt.toISOString(),
  };
}

export function toHubDto(hub: HubRecord): HubDto {
  return {
    id: hub.id,
    organizationId: hub.organizationId,
    name: hub.name,
    code: hub.code,
    address: hub.address,
    location: hub.location,
    serviceRadiusKm: hub.serviceRadiusKm,
    isActive: hub.isActive,
    createdAt: hub.createdAt.toISOString(),
    updatedAt: hub.updatedAt.toISOString(),
  };
}

export function toZoneDto(zone: DeliveryZoneRecord): DeliveryZoneDto {
  return {
    id: zone.id,
    organizationId: zone.organizationId,
    hubId: zone.hubId,
    name: zone.name,
    geometry: zone.geometry,
    baseFeeMinor: zone.baseFeeMinor,
    perKmFeeMinor: zone.perKmFeeMinor,
    slaMinutes: zone.slaMinutes,
    isActive: zone.isActive,
    createdAt: zone.createdAt.toISOString(),
    updatedAt: zone.updatedAt.toISOString(),
  };
}

export function toVehicleDto(vehicle: VehicleRecord): VehicleDto {
  return {
    id: vehicle.id,
    organizationId: vehicle.organizationId,
    plateNumber: vehicle.plateNumber,
    type: vehicle.type,
    maxWeightKg: vehicle.maxWeightKg,
    maxVolumeLiters: vehicle.maxVolumeLiters,
    status: vehicle.status,
    createdAt: vehicle.createdAt.toISOString(),
    updatedAt: vehicle.updatedAt.toISOString(),
  };
}

export function toDriverDto(
  driver: DriverRecord,
  context?: {
    user?: UserRecord | null;
    hubName?: string;
    vehiclePlate?: string | null;
    membershipStatus?: MembershipStatus;
  }
): DriverDto {
  return {
    id: driver.id,
    organizationId: driver.organizationId,
    userId: driver.userId,
    hubId: driver.hubId,
    vehicleId: driver.vehicleId,
    isVerified: driver.isVerified,
    availabilityStatus: driver.availabilityStatus,
    currentLocation: driver.currentLocation,
    lastLocationAt: driver.lastLocationAt
      ? driver.lastLocationAt.toISOString()
      : null,
    activeDeliveryCount: driver.activeDeliveryCount,
    pendingOfferCount: driver.pendingOfferCount,
    maxConcurrentDeliveries: driver.maxConcurrentDeliveries,
    reliabilityScore: driver.reliabilityScore,
    totalDeliveries: driver.totalDeliveries,
    ...(context?.user
      ? {
          user: {
            id: context.user.id,
            name: [context.user.firstName, context.user.lastName]
              .filter(Boolean)
              .join(' ')
              .trim(),
            email: context.user.email,
            phone: context.user.phoneNumber,
            isActive: context.user.isActive,
          },
        }
      : {}),
    ...(context?.hubName !== undefined ? { hubName: context.hubName } : {}),
    ...(context?.vehiclePlate !== undefined
      ? { vehiclePlate: context.vehiclePlate }
      : {}),
    ...(context?.membershipStatus !== undefined
      ? { membershipStatus: context.membershipStatus }
      : {}),
    createdAt: driver.createdAt.toISOString(),
    updatedAt: driver.updatedAt.toISOString(),
  };
}

export function toDeliveryDto(delivery: DeliveryRecord): DeliveryDto {
  return {
    id: delivery.id,
    organizationId: delivery.organizationId,
    hubId: delivery.hubId,
    zoneId: delivery.zoneId,
    customerId: delivery.customerId,
    intakeChannel: delivery.intakeChannel,
    trackingToken: delivery.trackingToken,
    ...(delivery.externalReferenceId
      ? { externalReferenceId: delivery.externalReferenceId }
      : {}),
    pickup: delivery.pickup,
    dropoff: delivery.dropoff,
    package: delivery.package,
    pricing: delivery.pricing,
    paymentMethod: delivery.paymentMethod,
    paymentStatus: delivery.paymentStatus,
    deliveryStatus: delivery.deliveryStatus,
    assignedDriverId: delivery.assignedDriverId,
    slaDeadlineAt: delivery.slaDeadlineAt.toISOString(),
    deliveredAt: delivery.deliveredAt ? delivery.deliveredAt.toISOString() : null,
    statusHistory: delivery.statusHistory.map((entry) => ({
      from: entry.from,
      to: entry.to,
      actorId: entry.actorId,
      actorRole: entry.actorRole,
      reason: entry.reason ?? null,
      timestamp: entry.timestamp.toISOString(),
    })),
    rating: delivery.rating
      ? {
          score: delivery.rating.score,
          comment: delivery.rating.comment,
          ratedAt: delivery.rating.ratedAt.toISOString(),
        }
      : null,
    createdAt: delivery.createdAt.toISOString(),
    updatedAt: delivery.updatedAt.toISOString(),
  };
}

export function toCustomerOrderDto(delivery: DeliveryRecord): CustomerOrderDto {
  return {
    id: delivery.id,
    organizationId: delivery.organizationId,
    trackingToken: delivery.trackingToken,
    pickup: delivery.pickup,
    dropoff: delivery.dropoff,
    package: delivery.package,
    pricing: delivery.pricing,
    paymentMethod: delivery.paymentMethod,
    paymentStatus: delivery.paymentStatus,
    deliveryStatus: delivery.deliveryStatus,
    slaDeadlineAt: delivery.slaDeadlineAt.toISOString(),
    deliveredAt: delivery.deliveredAt ? delivery.deliveredAt.toISOString() : null,
    statusHistory: delivery.statusHistory.map((entry) => ({
      from: entry.from,
      to: entry.to,
      timestamp: entry.timestamp.toISOString(),
      reason: entry.reason ?? null,
    })),
    rating: delivery.rating
      ? {
          score: delivery.rating.score,
          comment: delivery.rating.comment,
          ratedAt: delivery.rating.ratedAt.toISOString(),
        }
      : null,
    createdAt: delivery.createdAt.toISOString(),
  };
}

/**
 * Strictly sanitized projection for unauthenticated GET /api/v1/track/:token.
 * Never leaks OTP, customer email/ID, internal orgId, or unmasked phone numbers.
 */
export function toPublicTrackingDto(params: {
  delivery: DeliveryRecord;
  organizationName: string;
  driverSummary?: {
    firstName: string;
    phone: string;
    vehicleType: VehicleType | null;
    currentLocation: { type: 'Point'; coordinates: [number, number] } | null;
  } | null;
}): PublicTrackingDto {
  const { delivery, organizationName, driverSummary } = params;
  return {
    trackingToken: delivery.trackingToken,
    organizationName,
    deliveryStatus: delivery.deliveryStatus,
    pickupSummary: {
      address: delivery.pickup.address,
      location: delivery.pickup.location,
    },
    dropoffSummary: {
      address: delivery.dropoff.address,
      location: delivery.dropoff.location,
    },
    estimatedMinutes: delivery.pricing.estimatedMinutes,
    slaDeadlineAt: delivery.slaDeadlineAt.toISOString(),
    deliveredAt: delivery.deliveredAt ? delivery.deliveredAt.toISOString() : null,
    driverSummary: driverSummary
      ? {
          firstName: driverSummary.firstName,
          vehicleType: driverSummary.vehicleType,
          maskedPhone: maskPhoneNumber(driverSummary.phone),
          currentLocation: driverSummary.currentLocation,
        }
      : null,
    timeline: delivery.statusHistory.map((entry) => ({
      status: entry.to,
      timestamp: entry.timestamp.toISOString(),
    })),
  };
}

export interface ApiKeyPublicDto {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  webhookUrl: string | null;
  hasWebhookSecret: boolean;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export function toApiKeyPublicDto(record: ApiKeyRecord): ApiKeyPublicDto {
  return {
    id: record.id,
    name: record.name,
    keyPrefix: record.keyPrefix,
    scopes: record.scopes,
    webhookUrl: record.webhookUrl,
    hasWebhookSecret: Boolean(record.webhookSecretEncrypted),
    lastUsedAt: record.lastUsedAt ? record.lastUsedAt.toISOString() : null,
    revokedAt: record.revokedAt ? record.revokedAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
  };
}

export function toAssignmentDto(
  assignment: DeliveryAssignmentRecord
): DeliveryAssignmentDto {
  return {
    id: assignment.id,
    organizationId: assignment.organizationId,
    deliveryId: assignment.deliveryId,
    driverId: assignment.driverId,
    assignedBy: assignment.assignedBy,
    assignedByUserId: assignment.assignedByUserId,
    scoreBreakdown: assignment.scoreBreakdown,
    status: assignment.status,
    attemptNumber: assignment.attemptNumber,
    offeredAt: assignment.offeredAt.toISOString(),
    expiresAt: assignment.expiresAt.toISOString(),
    respondedAt: assignment.respondedAt
      ? assignment.respondedAt.toISOString()
      : null,
    rejectionReason: assignment.rejectionReason,
    createdAt: assignment.createdAt.toISOString(),
    updatedAt: assignment.updatedAt.toISOString(),
  };
}

/**
 * Safe Delivery Proof projection — NEVER exposes otpHash, otpSalt, otpCiphertext,
 * or raw storage keys.
 */
export function toDeliveryProofSummaryDto(
  proof: DeliveryProofRecord
): DeliveryProofSummaryDto {
  return {
    id: proof.id,
    organizationId: proof.organizationId,
    deliveryId: proof.deliveryId,
    driverId: proof.driverId,
    otpExpiresAt: proof.otpExpiresAt.toISOString(),
    otpAttempts: proof.otpAttempts,
    otpVerifiedAt: proof.otpVerifiedAt
      ? proof.otpVerifiedAt.toISOString()
      : null,
    isOverridden: proof.isOverridden,
    photoUrl: proof.photoUrl,
    signatureUrl: proof.signatureUrl,
    verifiedLocation: proof.verifiedLocation,
    dropoffDistanceMeters: proof.dropoffDistanceMeters,
    failureReason: proof.failureReason,
    notes: proof.notes,
    createdAt: proof.createdAt.toISOString(),
    updatedAt: proof.updatedAt.toISOString(),
  };
}
