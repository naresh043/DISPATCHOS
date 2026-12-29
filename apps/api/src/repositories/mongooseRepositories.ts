import mongoose, { type ClientSession, Types } from 'mongoose';
import { MEMBERSHIP_STATUSES, PLAN_CODES, SUBSCRIPTION_STATUSES } from '@dispatchos/shared';
import {
  ApiKeyModel,
  type ApiKeyDocument,
  AuditLogModel,
  type AuditLogDocument,
  DeliveryAssignmentModel,
  type DeliveryAssignmentDocument,
  DeliveryModel,
  type DeliveryDocument,
  DeliveryZoneModel,
  type DeliveryZoneDocument,
  DriverModel,
  type DriverDocument,
  HubModel,
  type HubDocument,
  IdempotencyKeyModel,
  type IdempotencyKeyDocument,
  MembershipModel,
  type MembershipDocument,
  OrganizationModel,
  type OrganizationDocument,
  OutboxEventModel,
  type OutboxEventDocument,
  PasswordResetTokenModel,
  type PasswordResetTokenDocument,
  RefreshTokenModel,
  type RefreshTokenDocument,
  SubscriptionModel,
  type SubscriptionDocument,
  UserModel,
  type UserDocument,
  VehicleModel,
  type VehicleDocument,
} from '../models/index.js';
import type {
  ApiKeyRecord,
  AuditLogRecord,
  DbSession,
  DeliveryAssignmentRecord,
  DeliveryRecord,
  DeliveryZoneRecord,
  DriverRecord,
  HubRecord,
  IdempotencyKeyRecord,
  MembershipRecord,
  OrganizationRecord,
  OutboxEventRecord,
  PasswordResetTokenRecord,
  Phase2Repositories,
  RefreshTokenRecord,
  SubscriptionRecord,
  UserRecord,
  VehicleRecord,
} from './types.js';

function asSession(session?: DbSession): ClientSession | undefined {
  return session as ClientSession | undefined;
}

function isValidObjectId(id: string): boolean {
  return Types.ObjectId.isValid(id);
}

function mapUser(doc: UserDocument): UserRecord {
  return {
    id: doc._id.toString(),
    firstName: doc.firstName,
    lastName: doc.lastName,
    email: doc.email,
    normalizedEmail: doc.normalizedEmail,
    passwordHash: doc.passwordHash ?? '',
    globalRole: doc.globalRole,
    phoneNumber: doc.phoneNumber,
    avatarUrl: doc.avatarUrl,
    isEmailVerified: doc.isEmailVerified,
    isActive: doc.isActive,
    lastLoginAt: doc.lastLoginAt,
    passwordChangedAt: doc.passwordChangedAt,
    savedAddresses: doc.savedAddresses.map((addr) => ({
      id: addr._id?.toString() ?? '',
      label: addr.label,
      address: addr.address,
      location: addr.location,
    })),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function mapRefreshToken(doc: RefreshTokenDocument): RefreshTokenRecord {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    tokenHash: doc.tokenHash,
    familyId: doc.familyId,
    replacedByTokenHash: doc.replacedByTokenHash,
    expiresAt: doc.expiresAt,
    revokedAt: doc.revokedAt,
    userAgent: doc.userAgent,
    ipAddress: doc.ipAddress,
    createdAt: doc.createdAt,
  };
}

function mapPasswordReset(doc: PasswordResetTokenDocument): PasswordResetTokenRecord {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    tokenHash: doc.tokenHash,
    expiresAt: doc.expiresAt,
    usedAt: doc.usedAt,
    createdAt: doc.createdAt,
  };
}

function mapOrg(doc: OrganizationDocument): OrganizationRecord {
  return {
    id: doc._id.toString(),
    name: doc.name,
    slug: doc.slug,
    organizationType: doc.organizationType,
    status: doc.status,
    ownerId: doc.ownerId.toString(),
    contactEmail: doc.contactEmail,
    phoneNumber: doc.phoneNumber,
    address: doc.address,
    timezone: doc.timezone,
    currency: doc.currency,
    settings: {
      currency: doc.settings.currency,
      timezone: doc.settings.timezone,
      operatingHours: {
        open: doc.settings.operatingHours.open,
        close: doc.settings.operatingHours.close,
      },
      requirePhotoPod: doc.settings.requirePhotoPod,
      requireOtpPod: doc.settings.requireOtpPod,
    },
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function mapSubscription(doc: SubscriptionDocument): SubscriptionRecord {
  return {
    id: doc._id.toString(),
    organizationId: doc.organizationId.toString(),
    planCode: doc.planCode,
    status: doc.status,
    currentPeriodStart: doc.currentPeriodStart,
    currentPeriodEnd: doc.currentPeriodEnd,
  };
}

function mapMembership(doc: MembershipDocument): MembershipRecord {
  return {
    id: doc._id.toString(),
    organizationId: doc.organizationId.toString(),
    userId: doc.userId ? doc.userId.toString() : null,
    role: doc.role,
    status: doc.status,
    hubIds: doc.hubIds.map((h) => h.toString()),
    invitedBy: doc.invitedBy ? doc.invitedBy.toString() : null,
    inviteEmail: doc.inviteEmail,
    inviteTokenHash: doc.inviteTokenHash,
    inviteExpiresAt: doc.inviteExpiresAt,
    joinedAt: doc.joinedAt,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function mapAuditLog(doc: AuditLogDocument): AuditLogRecord {
  return {
    id: doc._id.toString(),
    actorUserId: doc.actorUserId ? doc.actorUserId.toString() : null,
    organizationId: doc.organizationId ? doc.organizationId.toString() : null,
    actorRole: doc.actorRole,
    action: doc.action,
    resourceType: doc.resourceType,
    resourceId: doc.resourceId,
    metadata: (doc.metadata as Record<string, unknown>) ?? {},
    ipAddress: doc.ipAddress,
    userAgent: doc.userAgent,
    requestId: doc.requestId,
    createdAt: doc.createdAt,
  };
}

function mapHub(doc: HubDocument): HubRecord {
  return {
    id: doc._id.toString(),
    organizationId: doc.organizationId.toString(),
    name: doc.name,
    code: doc.code,
    address: doc.address,
    location: {
      type: 'Point',
      coordinates: [doc.location.coordinates[0], doc.location.coordinates[1]],
    },
    serviceRadiusKm: doc.serviceRadiusKm,
    isActive: doc.isActive,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function mapZone(doc: DeliveryZoneDocument): DeliveryZoneRecord {
  return {
    id: doc._id.toString(),
    organizationId: doc.organizationId.toString(),
    hubId: doc.hubId.toString(),
    name: doc.name,
    geometry: {
      type: 'Polygon',
      coordinates: doc.geometry.coordinates.map((ring) =>
        ring.map(([lng, lat]) => [lng, lat] as [number, number])
      ),
    },
    baseFeeMinor: doc.baseFeeMinor,
    perKmFeeMinor: doc.perKmFeeMinor,
    slaMinutes: doc.slaMinutes,
    isActive: doc.isActive,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function mapVehicle(doc: VehicleDocument): VehicleRecord {
  return {
    id: doc._id.toString(),
    organizationId: doc.organizationId.toString(),
    plateNumber: doc.plateNumber,
    type: doc.type,
    maxWeightKg: doc.maxWeightKg,
    maxVolumeLiters: doc.maxVolumeLiters,
    status: doc.status,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function mapDriver(doc: DriverDocument): DriverRecord {
  return {
    id: doc._id.toString(),
    organizationId: doc.organizationId.toString(),
    userId: doc.userId.toString(),
    hubId: doc.hubId.toString(),
    vehicleId: doc.vehicleId ? doc.vehicleId.toString() : null,
    isVerified: doc.isVerified,
    availabilityStatus: doc.availabilityStatus,
    currentLocation: {
      type: 'Point',
      coordinates: [
        doc.currentLocation.coordinates[0],
        doc.currentLocation.coordinates[1],
      ],
    },
    lastLocationAt: doc.lastLocationAt,
    activeDeliveryCount: doc.activeDeliveryCount,
    pendingOfferCount: doc.pendingOfferCount,
    maxConcurrentDeliveries: doc.maxConcurrentDeliveries,
    reliabilityScore: doc.reliabilityScore,
    totalDeliveries: doc.totalDeliveries,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function mapDelivery(doc: DeliveryDocument): DeliveryRecord {
  return {
    id: doc._id.toString(),
    organizationId: doc.organizationId.toString(),
    hubId: doc.hubId.toString(),
    zoneId: doc.zoneId ? doc.zoneId.toString() : null,
    customerId: doc.customerId ? doc.customerId.toString() : null,
    intakeChannel: doc.intakeChannel,
    trackingToken: doc.trackingToken,
    externalReferenceId: doc.externalReferenceId,
    pickup: {
      address: doc.pickup.address,
      contactName: doc.pickup.contactName,
      contactPhone: doc.pickup.contactPhone,
      contactEmail: doc.pickup.contactEmail ?? null,
      location: {
        type: 'Point',
        coordinates: [
          doc.pickup.location.coordinates[0],
          doc.pickup.location.coordinates[1],
        ],
      },
    },
    dropoff: {
      address: doc.dropoff.address,
      contactName: doc.dropoff.contactName,
      contactPhone: doc.dropoff.contactPhone,
      contactEmail: doc.dropoff.contactEmail ?? null,
      location: {
        type: 'Point',
        coordinates: [
          doc.dropoff.location.coordinates[0],
          doc.dropoff.location.coordinates[1],
        ],
      },
    },
    package: {
      description: doc.package.description,
      weightKg: doc.package.weightKg,
      priority: doc.package.priority,
    },
    pricing: {
      baseMinor: doc.pricing.baseMinor,
      distanceMinor: doc.pricing.distanceMinor,
      totalMinor: doc.pricing.totalMinor,
      currency: doc.pricing.currency,
      distanceKm: doc.pricing.distanceKm,
      estimatedMinutes: doc.pricing.estimatedMinutes,
    },
    paymentMethod: doc.paymentMethod,
    paymentStatus: doc.paymentStatus,
    deliveryStatus: doc.deliveryStatus,
    assignedDriverId: doc.assignedDriverId ? doc.assignedDriverId.toString() : null,
    slaDeadlineAt: doc.slaDeadlineAt,
    deliveredAt: doc.deliveredAt,
    statusHistory: doc.statusHistory.map((h) => ({
      from: h.from,
      to: h.to,
      actorId: h.actorId ? h.actorId.toString() : null,
      actorRole: h.actorRole,
      reason: h.reason ?? null,
      timestamp: h.timestamp,
    })),
    rating: doc.rating
      ? {
          score: doc.rating.score,
          comment: doc.rating.comment,
          ratedAt: doc.rating.ratedAt,
        }
      : null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function mapApiKey(doc: ApiKeyDocument): ApiKeyRecord {
  return {
    id: doc._id.toString(),
    organizationId: doc.organizationId.toString(),
    name: doc.name,
    keyPrefix: doc.keyPrefix,
    keyHash: doc.keyHash,
    scopes: [...doc.scopes],
    webhookUrl: doc.webhookUrl,
    webhookSecretEncrypted: doc.webhookSecretEncrypted ?? null,
    lastUsedAt: doc.lastUsedAt,
    revokedAt: doc.revokedAt,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function mapIdempotencyKey(doc: IdempotencyKeyDocument): IdempotencyKeyRecord {
  return {
    scope: doc.scope,
    key: doc.key,
    requestHash: doc.requestHash,
    responseStatus: doc.responseStatus,
    responseBody: (doc.responseBody as Record<string, unknown>) ?? {},
    expiresAt: doc.expiresAt,
    createdAt: doc.createdAt,
  };
}

function mapOutboxEvent(doc: OutboxEventDocument): OutboxEventRecord {
  return {
    id: doc._id.toString(),
    organizationId: doc.organizationId ? doc.organizationId.toString() : null,
    eventType: doc.eventType,
    aggregateType: doc.aggregateType,
    aggregateId: doc.aggregateId,
    payload: (doc.payload as Record<string, unknown>) ?? {},
    status: doc.status,
    attempts: doc.attempts,
    lastError: doc.lastError,
    processedAt: doc.processedAt,
    createdAt: doc.createdAt,
  };
}

function mapAssignment(doc: DeliveryAssignmentDocument): DeliveryAssignmentRecord {
  return {
    id: doc._id.toString(),
    organizationId: doc.organizationId.toString(),
    deliveryId: doc.deliveryId.toString(),
    driverId: doc.driverId.toString(),
    assignedBy: doc.assignedBy,
    assignedByUserId: doc.assignedByUserId ? doc.assignedByUserId.toString() : null,
    scoreBreakdown: doc.scoreBreakdown
      ? {
          proximity: doc.scoreBreakdown.proximity,
          workload: doc.scoreBreakdown.workload,
          capacity: doc.scoreBreakdown.capacity,
          zone: doc.scoreBreakdown.zone,
          reliability: doc.scoreBreakdown.reliability,
          total: doc.scoreBreakdown.total,
        }
      : null,
    status: doc.status,
    attemptNumber: doc.attemptNumber,
    offeredAt: doc.offeredAt,
    expiresAt: doc.expiresAt,
    respondedAt: doc.respondedAt,
    rejectionReason: doc.rejectionReason,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export function createMongooseRepositories(): Phase2Repositories {
  return {
    users: {
      async findById(id, opts) {
        if (!isValidObjectId(id)) return null;
        const query = UserModel.findById(id).session(asSession(opts?.session) ?? null);
        if (opts?.includePasswordHash) query.select('+passwordHash');
        const doc = await query.exec();
        return doc ? mapUser(doc) : null;
      },
      async findByNormalizedEmail(email, opts) {
        const query = UserModel.findOne({
          normalizedEmail: email.trim().toLowerCase(),
        }).session(asSession(opts?.session) ?? null);
        if (opts?.includePasswordHash) query.select('+passwordHash');
        const doc = await query.exec();
        return doc ? mapUser(doc) : null;
      },
      async create(data, session) {
        const [doc] = await UserModel.create([data], { session: asSession(session) });
        if (!doc) throw new Error('Failed to create user');
        return mapUser(doc);
      },
      async updateLastLogin(id, at, session) {
        if (!isValidObjectId(id)) return;
        await UserModel.updateOne(
          { _id: id },
          { $set: { lastLoginAt: at } },
          { session: asSession(session) }
        ).exec();
      },
      async updatePassword(id, passwordHash, changedAt, session) {
        if (!isValidObjectId(id)) return;
        await UserModel.updateOne(
          { _id: id },
          { $set: { passwordHash, passwordChangedAt: changedAt } },
          { session: asSession(session) }
        ).exec();
      },
    },

    refreshTokens: {
      async create(data, session) {
        const [doc] = await RefreshTokenModel.create(
          [
            {
              ...data,
              userId: new Types.ObjectId(data.userId),
            },
          ],
          { session: asSession(session) }
        );
        if (!doc) throw new Error('Failed to create refresh token');
        return mapRefreshToken(doc);
      },
      async findByTokenHash(tokenHash, session) {
        const doc = await RefreshTokenModel.findOne({ tokenHash })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapRefreshToken(doc) : null;
      },
      async consumeActiveToken(tokenHash, replacedByTokenHash, revokedAt, session) {
        const doc = await RefreshTokenModel.findOneAndUpdate(
          {
            tokenHash,
            revokedAt: null,
            expiresAt: { $gt: revokedAt },
          },
          {
            $set: {
              revokedAt,
              replacedByTokenHash,
            },
          },
          { new: true, session: asSession(session) }
        ).exec();
        return doc ? mapRefreshToken(doc) : null;
      },
      async revokeFamily(familyId, revokedAt, session) {
        const res = await RefreshTokenModel.updateMany(
          { familyId, revokedAt: null },
          { $set: { revokedAt } },
          { session: asSession(session) }
        ).exec();
        return res.modifiedCount;
      },
      async revokeAllForUser(userId, revokedAt, session) {
        if (!isValidObjectId(userId)) return 0;
        const res = await RefreshTokenModel.updateMany(
          { userId: new Types.ObjectId(userId), revokedAt: null },
          { $set: { revokedAt } },
          { session: asSession(session) }
        ).exec();
        return res.modifiedCount;
      },
    },

    passwordResetTokens: {
      async create(data, session) {
        const [doc] = await PasswordResetTokenModel.create(
          [
            {
              userId: new Types.ObjectId(data.userId),
              tokenHash: data.tokenHash,
              expiresAt: data.expiresAt,
              usedAt: null,
            },
          ],
          { session: asSession(session) }
        );
        if (!doc) throw new Error('Failed to create password reset token');
        return mapPasswordReset(doc);
      },
      async invalidateAllForUser(userId, usedAt, session) {
        if (!isValidObjectId(userId)) return;
        await PasswordResetTokenModel.updateMany(
          { userId: new Types.ObjectId(userId), usedAt: null },
          { $set: { usedAt } },
          { session: asSession(session) }
        ).exec();
      },
      async consumeValidToken(tokenHash, now, session) {
        const doc = await PasswordResetTokenModel.findOneAndUpdate(
          { tokenHash, usedAt: null, expiresAt: { $gt: now } },
          { $set: { usedAt: now } },
          { new: true, session: asSession(session) }
        ).exec();
        return doc ? mapPasswordReset(doc) : null;
      },
    },

    organizations: {
      async findById(id, session) {
        if (!isValidObjectId(id)) return null;
        const doc = await OrganizationModel.findById(id)
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapOrg(doc) : null;
      },
      async findBySlug(slug, session) {
        const doc = await OrganizationModel.findOne({
          slug: slug.trim().toLowerCase(),
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapOrg(doc) : null;
      },
      async create(data, session) {
        const [doc] = await OrganizationModel.create(
          [
            {
              ...data,
              ownerId: new Types.ObjectId(data.ownerId),
            },
          ],
          { session: asSession(session) }
        );
        if (!doc) throw new Error('Failed to create organization');
        return mapOrg(doc);
      },
      async updateById(id, patch, session) {
        if (!isValidObjectId(id)) return null;
        const doc = await OrganizationModel.findByIdAndUpdate(
          id,
          { $set: patch },
          { new: true, session: asSession(session) }
        ).exec();
        return doc ? mapOrg(doc) : null;
      },
      async updateStatus(id, status, session) {
        if (!isValidObjectId(id)) return null;
        const doc = await OrganizationModel.findByIdAndUpdate(
          id,
          { $set: { status } },
          { new: true, session: asSession(session) }
        ).exec();
        return doc ? mapOrg(doc) : null;
      },
      async listAll({ page, limit, status, search }) {
        const filter: Record<string, unknown> = {};
        if (status) filter['status'] = status;
        if (search && search.trim().length > 0) {
          const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          filter['$or'] = [
            { name: { $regex: escaped, $options: 'i' } },
            { slug: { $regex: escaped, $options: 'i' } },
          ];
        }
        const [docs, total] = await Promise.all([
          OrganizationModel.find(filter)
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .exec(),
          OrganizationModel.countDocuments(filter).exec(),
        ]);
        return { items: docs.map(mapOrg), total };
      },
    },

    subscriptions: {
      async createDefaultFree(organizationId, now, session) {
        const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
        const [doc] = await SubscriptionModel.create(
          [
            {
              organizationId: new Types.ObjectId(organizationId),
              planCode: PLAN_CODES.FREE,
              billingCycle: 'MONTHLY',
              status: SUBSCRIPTION_STATUSES.ACTIVE,
              currentPeriodStart: now,
              currentPeriodEnd: periodEnd,
              usageThisPeriod: { deliveriesCount: 0 },
              cancelAtPeriodEnd: false,
            },
          ],
          { session: asSession(session) }
        );
        if (!doc) throw new Error('Failed to create default FREE subscription');
        return mapSubscription(doc);
      },
      async findByOrganizationId(organizationId, session) {
        if (!isValidObjectId(organizationId)) return null;
        const doc = await SubscriptionModel.findOne({
          organizationId: new Types.ObjectId(organizationId),
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapSubscription(doc) : null;
      },
      async incrementDeliveriesCount(organizationId, delta, session) {
        if (!isValidObjectId(organizationId) || delta === 0) return;
        await SubscriptionModel.updateOne(
          { organizationId: new Types.ObjectId(organizationId) },
          { $inc: { 'usageThisPeriod.deliveriesCount': delta } },
          { session: asSession(session) }
        ).exec();
      },
    },

    memberships: {
      async findByOrgAndUser(organizationId, userId, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(userId)) return null;
        const doc = await MembershipModel.findOne({
          organizationId: new Types.ObjectId(organizationId),
          userId: new Types.ObjectId(userId),
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapMembership(doc) : null;
      },
      async findByOrgAndId(organizationId, membershipId, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(membershipId)) return null;
        const doc = await MembershipModel.findOne({
          _id: new Types.ObjectId(membershipId),
          organizationId: new Types.ObjectId(organizationId),
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapMembership(doc) : null;
      },
      async findByUserId(userId, opts) {
        if (!isValidObjectId(userId)) return [];
        const filter: Record<string, unknown> = {
          userId: new Types.ObjectId(userId),
        };
        if (opts?.status) filter['status'] = opts.status;
        const docs = await MembershipModel.find(filter)
          .session(asSession(opts?.session) ?? null)
          .exec();
        return docs.map(mapMembership);
      },
      async findByInviteTokenHash(tokenHash, session) {
        const doc = await MembershipModel.findOne({
          inviteTokenHash: tokenHash,
          status: MEMBERSHIP_STATUSES.INVITED,
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapMembership(doc) : null;
      },
      async findPendingInviteByEmail(organizationId, inviteEmail, session) {
        if (!isValidObjectId(organizationId)) return null;
        const doc = await MembershipModel.findOne({
          organizationId: new Types.ObjectId(organizationId),
          inviteEmail: inviteEmail.trim().toLowerCase(),
          status: MEMBERSHIP_STATUSES.INVITED,
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapMembership(doc) : null;
      },
      async create(data, session) {
        const [doc] = await MembershipModel.create(
          [
            {
              ...data,
              organizationId: new Types.ObjectId(data.organizationId),
              userId: data.userId ? new Types.ObjectId(data.userId) : null,
              hubIds: data.hubIds.map((id) => new Types.ObjectId(id)),
              invitedBy: data.invitedBy ? new Types.ObjectId(data.invitedBy) : null,
            },
          ],
          { session: asSession(session) }
        );
        if (!doc) throw new Error('Failed to create membership');
        return mapMembership(doc);
      },
      async acceptInvitation(membershipId, organizationId, userId, joinedAt, session) {
        if (
          !isValidObjectId(membershipId) ||
          !isValidObjectId(organizationId) ||
          !isValidObjectId(userId)
        ) {
          return null;
        }
        const doc = await MembershipModel.findOneAndUpdate(
          {
            _id: new Types.ObjectId(membershipId),
            organizationId: new Types.ObjectId(organizationId),
            status: MEMBERSHIP_STATUSES.INVITED,
          },
          {
            $set: {
              userId: new Types.ObjectId(userId),
              status: MEMBERSHIP_STATUSES.ACTIVE,
              joinedAt,
              inviteTokenHash: null,
              inviteExpiresAt: null,
            },
          },
          { new: true, session: asSession(session) }
        ).exec();
        return doc ? mapMembership(doc) : null;
      },
      async updateRoleAndHubs(organizationId, membershipId, role, hubIds, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(membershipId)) return null;
        const doc = await MembershipModel.findOneAndUpdate(
          {
            _id: new Types.ObjectId(membershipId),
            organizationId: new Types.ObjectId(organizationId),
          },
          {
            $set: {
              role,
              hubIds: hubIds.map((id) => new Types.ObjectId(id)),
            },
          },
          { new: true, session: asSession(session) }
        ).exec();
        return doc ? mapMembership(doc) : null;
      },
      async updateStatus(organizationId, membershipId, status, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(membershipId)) return null;
        const doc = await MembershipModel.findOneAndUpdate(
          {
            _id: new Types.ObjectId(membershipId),
            organizationId: new Types.ObjectId(organizationId),
          },
          {
            $set: {
              status,
              ...(status === MEMBERSHIP_STATUSES.REVOKED
                ? { inviteTokenHash: null, inviteExpiresAt: null }
                : {}),
            },
          },
          { new: true, session: asSession(session) }
        ).exec();
        return doc ? mapMembership(doc) : null;
      },
      async listByOrganization({ organizationId, page, limit, status, role }) {
        if (!isValidObjectId(organizationId)) return { items: [], total: 0 };
        const filter: Record<string, unknown> = {
          organizationId: new Types.ObjectId(organizationId),
        };
        if (status) filter['status'] = status;
        if (role) filter['role'] = role;

        const [docs, total] = await Promise.all([
          MembershipModel.find(filter)
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .exec(),
          MembershipModel.countDocuments(filter).exec(),
        ]);
        return { items: docs.map(mapMembership), total };
      },
    },

    auditLogs: {
      async append(entry, session) {
        const [doc] = await AuditLogModel.create(
          [
            {
              ...entry,
              actorUserId: entry.actorUserId
                ? new Types.ObjectId(entry.actorUserId)
                : null,
              organizationId: entry.organizationId
                ? new Types.ObjectId(entry.organizationId)
                : null,
            },
          ],
          { session: asSession(session) }
        );
        if (!doc) throw new Error('Failed to write audit log');
        return mapAuditLog(doc);
      },
      async list({ page, limit, organizationId, actorUserId, action }) {
        const filter: Record<string, unknown> = {};
        if (organizationId && isValidObjectId(organizationId)) {
          filter['organizationId'] = new Types.ObjectId(organizationId);
        }
        if (actorUserId && isValidObjectId(actorUserId)) {
          filter['actorUserId'] = new Types.ObjectId(actorUserId);
        }
        if (action && action.trim().length > 0) {
          filter['action'] = action.trim();
        }
        const [docs, total] = await Promise.all([
          AuditLogModel.find(filter)
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .exec(),
          AuditLogModel.countDocuments(filter).exec(),
        ]);
        return { items: docs.map(mapAuditLog), total };
      },
    },

    hubs: {
      async findByOrgAndId(organizationId, hubId, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(hubId)) return null;
        const doc = await HubModel.findOne({
          _id: new Types.ObjectId(hubId),
          organizationId: new Types.ObjectId(organizationId),
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapHub(doc) : null;
      },
      async findByOrgAndCode(organizationId, code, session) {
        if (!isValidObjectId(organizationId)) return null;
        const doc = await HubModel.findOne({
          organizationId: new Types.ObjectId(organizationId),
          code: code.trim().toUpperCase(),
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapHub(doc) : null;
      },
      async create(data, session) {
        const [doc] = await HubModel.create(
          [
            {
              ...data,
              organizationId: new Types.ObjectId(data.organizationId),
              code: data.code.trim().toUpperCase(),
            },
          ],
          { session: asSession(session) }
        );
        if (!doc) throw new Error('Failed to create hub');
        return mapHub(doc);
      },
      async updateByOrgAndId(organizationId, hubId, patch, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(hubId)) return null;
        const doc = await HubModel.findOneAndUpdate(
          {
            _id: new Types.ObjectId(hubId),
            organizationId: new Types.ObjectId(organizationId),
          },
          { $set: patch },
          { new: true, session: asSession(session) }
        ).exec();
        return doc ? mapHub(doc) : null;
      },
      async listByOrganization({ organizationId, page, limit, allowedHubIds, isActive, search }) {
        if (!isValidObjectId(organizationId)) return { items: [], total: 0 };
        const filter: Record<string, unknown> = {
          organizationId: new Types.ObjectId(organizationId),
        };
        if (allowedHubIds) {
          filter['_id'] = {
            $in: allowedHubIds.filter(isValidObjectId).map((id) => new Types.ObjectId(id)),
          };
        }
        if (typeof isActive === 'boolean') filter['isActive'] = isActive;
        if (search?.trim()) {
          const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          filter['$or'] = [
            { name: { $regex: escaped, $options: 'i' } },
            { code: { $regex: escaped, $options: 'i' } },
            { address: { $regex: escaped, $options: 'i' } },
          ];
        }
        const [docs, total] = await Promise.all([
          HubModel.find(filter)
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .exec(),
          HubModel.countDocuments(filter).exec(),
        ]);
        return { items: docs.map(mapHub), total };
      },
    },

    zones: {
      async findByOrgAndId(organizationId, zoneId, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(zoneId)) return null;
        const doc = await DeliveryZoneModel.findOne({
          _id: new Types.ObjectId(zoneId),
          organizationId: new Types.ObjectId(organizationId),
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapZone(doc) : null;
      },
      async create(data, session) {
        const [doc] = await DeliveryZoneModel.create(
          [
            {
              ...data,
              organizationId: new Types.ObjectId(data.organizationId),
              hubId: new Types.ObjectId(data.hubId),
            },
          ],
          { session: asSession(session) }
        );
        if (!doc) throw new Error('Failed to create delivery zone');
        return mapZone(doc);
      },
      async updateByOrgAndId(organizationId, zoneId, patch, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(zoneId)) return null;
        const updateSet: Record<string, unknown> = { ...patch };
        if (patch.hubId) {
          updateSet['hubId'] = new Types.ObjectId(patch.hubId);
        }
        const doc = await DeliveryZoneModel.findOneAndUpdate(
          {
            _id: new Types.ObjectId(zoneId),
            organizationId: new Types.ObjectId(organizationId),
          },
          { $set: updateSet },
          { new: true, session: asSession(session) }
        ).exec();
        return doc ? mapZone(doc) : null;
      },
      async listByOrganization({ organizationId, page, limit, allowedHubIds, hubId, isActive }) {
        if (!isValidObjectId(organizationId)) return { items: [], total: 0 };
        const filter: Record<string, unknown> = {
          organizationId: new Types.ObjectId(organizationId),
        };
        if (hubId && isValidObjectId(hubId)) {
          filter['hubId'] = new Types.ObjectId(hubId);
        } else if (allowedHubIds) {
          filter['hubId'] = {
            $in: allowedHubIds.filter(isValidObjectId).map((id) => new Types.ObjectId(id)),
          };
        }
        if (typeof isActive === 'boolean') filter['isActive'] = isActive;

        const [docs, total] = await Promise.all([
          DeliveryZoneModel.find(filter)
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .exec(),
          DeliveryZoneModel.countDocuments(filter).exec(),
        ]);
        return { items: docs.map(mapZone), total };
      },
      async findContainingPoint(organizationId, point) {
        if (!isValidObjectId(organizationId)) return null;
        const doc = await DeliveryZoneModel.findOne({
          organizationId: new Types.ObjectId(organizationId),
          isActive: true,
          geometry: {
            $geoIntersects: {
              $geometry: {
                type: 'Point',
                coordinates: point,
              },
            },
          },
        })
          .sort({ slaMinutes: 1, createdAt: 1 })
          .exec();
        return doc ? mapZone(doc) : null;
      },
    },

    vehicles: {
      async findByOrgAndId(organizationId, vehicleId, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(vehicleId)) return null;
        const doc = await VehicleModel.findOne({
          _id: new Types.ObjectId(vehicleId),
          organizationId: new Types.ObjectId(organizationId),
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapVehicle(doc) : null;
      },
      async findByOrgAndPlate(organizationId, plateNumber, session) {
        if (!isValidObjectId(organizationId)) return null;
        const doc = await VehicleModel.findOne({
          organizationId: new Types.ObjectId(organizationId),
          plateNumber: plateNumber.trim().toUpperCase(),
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapVehicle(doc) : null;
      },
      async create(data, session) {
        const [doc] = await VehicleModel.create(
          [
            {
              ...data,
              organizationId: new Types.ObjectId(data.organizationId),
              plateNumber: data.plateNumber.trim().toUpperCase(),
            },
          ],
          { session: asSession(session) }
        );
        if (!doc) throw new Error('Failed to create vehicle');
        return mapVehicle(doc);
      },
      async updateByOrgAndId(organizationId, vehicleId, patch, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(vehicleId)) return null;
        const doc = await VehicleModel.findOneAndUpdate(
          {
            _id: new Types.ObjectId(vehicleId),
            organizationId: new Types.ObjectId(organizationId),
          },
          { $set: patch },
          { new: true, session: asSession(session) }
        ).exec();
        return doc ? mapVehicle(doc) : null;
      },
      async listByOrganization({ organizationId, page, limit, status, type }) {
        if (!isValidObjectId(organizationId)) return { items: [], total: 0 };
        const filter: Record<string, unknown> = {
          organizationId: new Types.ObjectId(organizationId),
        };
        if (status) filter['status'] = status;
        if (type) filter['type'] = type;
        const [docs, total] = await Promise.all([
          VehicleModel.find(filter)
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .exec(),
          VehicleModel.countDocuments(filter).exec(),
        ]);
        return { items: docs.map(mapVehicle), total };
      },
    },

    drivers: {
      async findByOrgAndId(organizationId, driverId, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(driverId)) return null;
        const doc = await DriverModel.findOne({
          _id: new Types.ObjectId(driverId),
          organizationId: new Types.ObjectId(organizationId),
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapDriver(doc) : null;
      },
      async findByOrgAndUser(organizationId, userId, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(userId)) return null;
        const doc = await DriverModel.findOne({
          organizationId: new Types.ObjectId(organizationId),
          userId: new Types.ObjectId(userId),
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapDriver(doc) : null;
      },
      async create(data, session) {
        const [doc] = await DriverModel.create(
          [
            {
              ...data,
              organizationId: new Types.ObjectId(data.organizationId),
              userId: new Types.ObjectId(data.userId),
              hubId: new Types.ObjectId(data.hubId),
              vehicleId: data.vehicleId ? new Types.ObjectId(data.vehicleId) : null,
            },
          ],
          { session: asSession(session) }
        );
        if (!doc) throw new Error('Failed to create driver');
        return mapDriver(doc);
      },
      async updateByOrgAndId(organizationId, driverId, patch, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(driverId)) return null;
        const updateSet: Record<string, unknown> = { ...patch };
        if (patch.hubId !== undefined) {
          updateSet['hubId'] = new Types.ObjectId(patch.hubId);
        }
        if (patch.vehicleId !== undefined) {
          updateSet['vehicleId'] = patch.vehicleId
            ? new Types.ObjectId(patch.vehicleId)
            : null;
        }
        const doc = await DriverModel.findOneAndUpdate(
          {
            _id: new Types.ObjectId(driverId),
            organizationId: new Types.ObjectId(organizationId),
          },
          { $set: updateSet },
          { new: true, session: asSession(session) }
        ).exec();
        return doc ? mapDriver(doc) : null;
      },
      async adjustCounters(organizationId, driverId, delta, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(driverId)) return null;
        const incFields: Record<string, number> = {};
        if (delta.pendingOfferDelta) {
          incFields['pendingOfferCount'] = delta.pendingOfferDelta;
        }
        if (delta.activeDeliveryDelta) {
          incFields['activeDeliveryCount'] = delta.activeDeliveryDelta;
        }
        if (Object.keys(incFields).length === 0) {
          const doc = await DriverModel.findOne({
            _id: new Types.ObjectId(driverId),
            organizationId: new Types.ObjectId(organizationId),
          })
            .session(asSession(session) ?? null)
            .exec();
          return doc ? mapDriver(doc) : null;
        }
        const doc = await DriverModel.findOneAndUpdate(
          {
            _id: new Types.ObjectId(driverId),
            organizationId: new Types.ObjectId(organizationId),
          },
          { $inc: incFields },
          { new: true, session: asSession(session) }
        ).exec();
        if (doc && (doc.pendingOfferCount < 0 || doc.activeDeliveryCount < 0)) {
          await DriverModel.updateOne(
            { _id: doc._id },
            {
              $set: {
                pendingOfferCount: Math.max(0, doc.pendingOfferCount),
                activeDeliveryCount: Math.max(0, doc.activeDeliveryCount),
              },
            },
            { session: asSession(session) }
          ).exec();
          doc.pendingOfferCount = Math.max(0, doc.pendingOfferCount);
          doc.activeDeliveryCount = Math.max(0, doc.activeDeliveryCount);
        }
        return doc ? mapDriver(doc) : null;
      },
      async listByOrganization({
        organizationId,
        page,
        limit,
        allowedHubIds,
        hubId,
        availabilityStatus,
        isVerified,
      }) {
        if (!isValidObjectId(organizationId)) return { items: [], total: 0 };
        const filter: Record<string, unknown> = {
          organizationId: new Types.ObjectId(organizationId),
        };
        if (hubId && isValidObjectId(hubId)) {
          filter['hubId'] = new Types.ObjectId(hubId);
        } else if (allowedHubIds) {
          filter['hubId'] = {
            $in: allowedHubIds.filter(isValidObjectId).map((id) => new Types.ObjectId(id)),
          };
        }
        if (availabilityStatus) filter['availabilityStatus'] = availabilityStatus;
        if (typeof isVerified === 'boolean') filter['isVerified'] = isVerified;

        const [docs, total] = await Promise.all([
          DriverModel.find(filter)
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .exec(),
          DriverModel.countDocuments(filter).exec(),
        ]);
        return { items: docs.map(mapDriver), total };
      },
    },

    deliveries: {
      async findByOrgAndId(organizationId, deliveryId, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(deliveryId)) return null;
        const doc = await DeliveryModel.findOne({
          _id: new Types.ObjectId(deliveryId),
          organizationId: new Types.ObjectId(organizationId),
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapDelivery(doc) : null;
      },
      async findByCustomerAndId(customerId, deliveryId, session) {
        if (!isValidObjectId(customerId) || !isValidObjectId(deliveryId)) return null;
        const doc = await DeliveryModel.findOne({
          _id: new Types.ObjectId(deliveryId),
          customerId: new Types.ObjectId(customerId),
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapDelivery(doc) : null;
      },
      async findByTrackingToken(trackingToken) {
        const doc = await DeliveryModel.findOne({ trackingToken }).exec();
        return doc ? mapDelivery(doc) : null;
      },
      async findByOrgAndExternalRef(organizationId, externalReferenceId, session) {
        if (!isValidObjectId(organizationId)) return null;
        const doc = await DeliveryModel.findOne({
          organizationId: new Types.ObjectId(organizationId),
          externalReferenceId,
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapDelivery(doc) : null;
      },
      async create(data, session) {
        const [doc] = await DeliveryModel.create(
          [
            {
              ...data,
              organizationId: new Types.ObjectId(data.organizationId),
              hubId: new Types.ObjectId(data.hubId),
              zoneId: data.zoneId ? new Types.ObjectId(data.zoneId) : null,
              customerId: data.customerId ? new Types.ObjectId(data.customerId) : null,
              assignedDriverId: data.assignedDriverId
                ? new Types.ObjectId(data.assignedDriverId)
                : null,
              statusHistory: data.statusHistory.map((h) => ({
                ...h,
                actorId: h.actorId ? new Types.ObjectId(h.actorId) : null,
              })),
            },
          ],
          { session: asSession(session) }
        );
        if (!doc) throw new Error('Failed to create delivery');
        return mapDelivery(doc);
      },
      async transitionStatus({
        organizationId,
        deliveryId,
        expectedCurrentStatus,
        toStatus,
        historyEntry,
        assignedDriverId,
        deliveredAt,
        session,
      }) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(deliveryId)) return null;
        const setFields: Record<string, unknown> = { deliveryStatus: toStatus };
        if (deliveredAt !== undefined) {
          setFields['deliveredAt'] = deliveredAt;
        }
        if (assignedDriverId !== undefined) {
          setFields['assignedDriverId'] = assignedDriverId
            ? new Types.ObjectId(assignedDriverId)
            : null;
        }
        const doc = await DeliveryModel.findOneAndUpdate(
          {
            _id: new Types.ObjectId(deliveryId),
            organizationId: new Types.ObjectId(organizationId),
            deliveryStatus: expectedCurrentStatus,
          },
          {
            $set: setFields,
            $push: {
              statusHistory: {
                ...historyEntry,
                actorId: historyEntry.actorId
                  ? new Types.ObjectId(historyEntry.actorId)
                  : null,
              },
            },
          },
          { new: true, session: asSession(session) }
        ).exec();
        return doc ? mapDelivery(doc) : null;
      },
      async setRating({ customerId, deliveryId, rating, session }) {
        if (!isValidObjectId(customerId) || !isValidObjectId(deliveryId)) return null;
        const doc = await DeliveryModel.findOneAndUpdate(
          {
            _id: new Types.ObjectId(deliveryId),
            customerId: new Types.ObjectId(customerId),
            deliveryStatus: 'DELIVERED',
          },
          { $set: { rating } },
          { new: true, session: asSession(session) }
        ).exec();
        return doc ? mapDelivery(doc) : null;
      },
      async listByScope({
        organizationId,
        allowedHubIds,
        assignedDriverId,
        customerId,
        status,
        paymentStatus,
        hubId,
        driverId,
        search,
        fromDate,
        toDate,
        page,
        limit,
      }) {
        const filter: Record<string, unknown> = {};
        if (organizationId && isValidObjectId(organizationId)) {
          filter['organizationId'] = new Types.ObjectId(organizationId);
        }
        if (hubId && isValidObjectId(hubId)) {
          filter['hubId'] = new Types.ObjectId(hubId);
        } else if (allowedHubIds) {
          filter['hubId'] = {
            $in: allowedHubIds.filter(isValidObjectId).map((id) => new Types.ObjectId(id)),
          };
        }
        if (assignedDriverId && isValidObjectId(assignedDriverId)) {
          filter['assignedDriverId'] = new Types.ObjectId(assignedDriverId);
        } else if (driverId && isValidObjectId(driverId)) {
          filter['assignedDriverId'] = new Types.ObjectId(driverId);
        }
        if (customerId && isValidObjectId(customerId)) {
          filter['customerId'] = new Types.ObjectId(customerId);
        }
        if (status) filter['deliveryStatus'] = status;
        if (paymentStatus) filter['paymentStatus'] = paymentStatus;
        if (fromDate || toDate) {
          const range: Record<string, Date> = {};
          if (fromDate) range['$gte'] = fromDate;
          if (toDate) range['$lte'] = toDate;
          filter['createdAt'] = range;
        }
        if (search?.trim()) {
          const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          filter['$or'] = [
            { trackingToken: { $regex: escaped, $options: 'i' } },
            { externalReferenceId: { $regex: escaped, $options: 'i' } },
            { 'pickup.address': { $regex: escaped, $options: 'i' } },
            { 'dropoff.address': { $regex: escaped, $options: 'i' } },
            { 'dropoff.contactName': { $regex: escaped, $options: 'i' } },
          ];
        }
        const [docs, total] = await Promise.all([
          DeliveryModel.find(filter)
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .exec(),
          DeliveryModel.countDocuments(filter).exec(),
        ]);
        return { items: docs.map(mapDelivery), total };
      },
    },

    apiKeys: {
      async findActiveByKeyHash(keyHash) {
        const doc = await ApiKeyModel.findOne({ keyHash, revokedAt: null })
          .select('+webhookSecretEncrypted')
          .exec();
        return doc ? mapApiKey(doc) : null;
      },
      async findByOrgAndId(organizationId, apiKeyId) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(apiKeyId)) return null;
        const doc = await ApiKeyModel.findOne({
          _id: new Types.ObjectId(apiKeyId),
          organizationId: new Types.ObjectId(organizationId),
        }).exec();
        return doc ? mapApiKey(doc) : null;
      },
      async create(data, session) {
        const [doc] = await ApiKeyModel.create(
          [
            {
              ...data,
              organizationId: new Types.ObjectId(data.organizationId),
            },
          ],
          { session: asSession(session) }
        );
        if (!doc) throw new Error('Failed to create API key');
        return mapApiKey(doc);
      },
      async listByOrganization(organizationId) {
        if (!isValidObjectId(organizationId)) return [];
        const docs = await ApiKeyModel.find({
          organizationId: new Types.ObjectId(organizationId),
        })
          .select('+webhookSecretEncrypted')
          .sort({ createdAt: -1 })
          .exec();
        return docs.map(mapApiKey);
      },
      async touchLastUsed(id, at) {
        if (!isValidObjectId(id)) return;
        await ApiKeyModel.updateOne(
          { _id: new Types.ObjectId(id) },
          { $set: { lastUsedAt: at } }
        ).exec();
      },
      async revoke(organizationId, apiKeyId, revokedAt) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(apiKeyId)) return null;
        const doc = await ApiKeyModel.findOneAndUpdate(
          {
            _id: new Types.ObjectId(apiKeyId),
            organizationId: new Types.ObjectId(organizationId),
            revokedAt: null,
          },
          { $set: { revokedAt } },
          { new: true }
        ).exec();
        return doc ? mapApiKey(doc) : null;
      },
    },

    idempotencyKeys: {
      async find(scope, key) {
        const doc = await IdempotencyKeyModel.findOne({ scope, key }).exec();
        return doc ? mapIdempotencyKey(doc) : null;
      },
      async save(record) {
        const [doc] = await IdempotencyKeyModel.create([record]);
        if (!doc) throw new Error('Failed to save idempotency key');
        return mapIdempotencyKey(doc);
      },
    },

    outboxEvents: {
      async append(event, session) {
        const [doc] = await OutboxEventModel.create(
          [
            {
              ...event,
              organizationId: event.organizationId
                ? new Types.ObjectId(event.organizationId)
                : null,
              status: 'PENDING',
              attempts: 0,
              lastError: null,
              processedAt: null,
            },
          ],
          { session: asSession(session) }
        );
        if (!doc) throw new Error('Failed to append outbox event');
        return mapOutboxEvent(doc);
      },
      async listByOrganization(organizationId, limit = 50) {
        if (!isValidObjectId(organizationId)) return [];
        const docs = await OutboxEventModel.find({
          organizationId: new Types.ObjectId(organizationId),
        })
          .sort({ createdAt: -1 })
          .limit(limit)
          .exec();
        return docs.map(mapOutboxEvent);
      },
    },

    assignments: {
      async findByOrgAndId(organizationId, assignmentId, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(assignmentId)) return null;
        const doc = await DeliveryAssignmentModel.findOne({
          _id: new Types.ObjectId(assignmentId),
          organizationId: new Types.ObjectId(organizationId),
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapAssignment(doc) : null;
      },
      async findActiveOfferedByDelivery(organizationId, deliveryId, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(deliveryId)) return null;
        const doc = await DeliveryAssignmentModel.findOne({
          organizationId: new Types.ObjectId(organizationId),
          deliveryId: new Types.ObjectId(deliveryId),
          status: 'OFFERED',
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapAssignment(doc) : null;
      },
      async findActiveAcceptedByDelivery(organizationId, deliveryId, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(deliveryId)) return null;
        const doc = await DeliveryAssignmentModel.findOne({
          organizationId: new Types.ObjectId(organizationId),
          deliveryId: new Types.ObjectId(deliveryId),
          status: 'ACCEPTED',
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapAssignment(doc) : null;
      },
      async findExpiredOffered(now, limit = 50) {
        const docs = await DeliveryAssignmentModel.find({
          status: 'OFFERED',
          expiresAt: { $lte: now },
        })
          .sort({ expiresAt: 1 })
          .limit(limit)
          .exec();
        return docs.map(mapAssignment);
      },
      async listByDelivery(organizationId, deliveryId) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(deliveryId)) return [];
        const docs = await DeliveryAssignmentModel.find({
          organizationId: new Types.ObjectId(organizationId),
          deliveryId: new Types.ObjectId(deliveryId),
        })
          .sort({ attemptNumber: 1, createdAt: 1 })
          .exec();
        return docs.map(mapAssignment);
      },
      async listByDriver(organizationId, driverId, statuses) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(driverId)) return [];
        const filter: Record<string, unknown> = {
          organizationId: new Types.ObjectId(organizationId),
          driverId: new Types.ObjectId(driverId),
        };
        if (statuses && statuses.length > 0) {
          filter['status'] = { $in: statuses };
        }
        const docs = await DeliveryAssignmentModel.find(filter)
          .sort({ createdAt: -1 })
          .limit(50)
          .exec();
        return docs.map(mapAssignment);
      },
      async listOfferedByOrganization(organizationId) {
        if (!isValidObjectId(organizationId)) return [];
        const docs = await DeliveryAssignmentModel.find({
          organizationId: new Types.ObjectId(organizationId),
          status: 'OFFERED',
        })
          .sort({ expiresAt: 1 })
          .exec();
        return docs.map(mapAssignment);
      },
      async create(data, session) {
        const [doc] = await DeliveryAssignmentModel.create(
          [
            {
              ...data,
              organizationId: new Types.ObjectId(data.organizationId),
              deliveryId: new Types.ObjectId(data.deliveryId),
              driverId: new Types.ObjectId(data.driverId),
              assignedByUserId: data.assignedByUserId
                ? new Types.ObjectId(data.assignedByUserId)
                : null,
            },
          ],
          { session: asSession(session) }
        );
        if (!doc) throw new Error('Failed to create delivery assignment');
        return mapAssignment(doc);
      },
      async transitionStatus({
        organizationId,
        assignmentId,
        expectedStatus,
        toStatus,
        respondedAt,
        rejectionReason,
        session,
      }) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(assignmentId)) return null;
        const setFields: Record<string, unknown> = { status: toStatus };
        if (respondedAt !== undefined) setFields['respondedAt'] = respondedAt;
        if (rejectionReason !== undefined) {
          setFields['rejectionReason'] = rejectionReason;
        }
        const doc = await DeliveryAssignmentModel.findOneAndUpdate(
          {
            _id: new Types.ObjectId(assignmentId),
            organizationId: new Types.ObjectId(organizationId),
            status: expectedStatus,
          },
          { $set: setFields },
          { new: true, session: asSession(session) }
        ).exec();
        return doc ? mapAssignment(doc) : null;
      },
    },

    async runInTransaction<T>(fn: (session?: DbSession) => Promise<T>): Promise<T> {
      const session = await mongoose.startSession();
      try {
        let result!: T;
        await session.withTransaction(async () => {
          result = await fn(session);
        });
        return result;
      } finally {
        await session.endSession();
      }
    },
  };
}
