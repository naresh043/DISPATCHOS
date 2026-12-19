import mongoose, { type ClientSession, Types } from 'mongoose';
import { MEMBERSHIP_STATUSES, PLAN_CODES, SUBSCRIPTION_STATUSES } from '@dispatchos/shared';
import {
  AuditLogModel,
  type AuditLogDocument,
  MembershipModel,
  type MembershipDocument,
  OrganizationModel,
  type OrganizationDocument,
  PasswordResetTokenModel,
  type PasswordResetTokenDocument,
  RefreshTokenModel,
  type RefreshTokenDocument,
  SubscriptionModel,
  type SubscriptionDocument,
  UserModel,
  type UserDocument,
} from '../models/index.js';
import type {
  AuditLogRecord,
  DbSession,
  MembershipRecord,
  OrganizationRecord,
  PasswordResetTokenRecord,
  Phase2Repositories,
  RefreshTokenRecord,
  SubscriptionRecord,
  UserRecord,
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
