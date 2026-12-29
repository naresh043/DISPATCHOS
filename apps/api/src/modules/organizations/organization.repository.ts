import { Types } from 'mongoose';
import {
  MEMBERSHIP_STATUSES,
  PLAN_CODES,
  SUBSCRIPTION_STATUSES,
} from '@dispatchos/shared';
import {
  asSession,
  isValidObjectId,
} from '../../core/db/repositories/mongooseHelpers.js';
import type {
  ApiKeyRecord,
  ApiKeyRepository,
  MembershipRecord,
  MembershipRepository,
  OrganizationRecord,
  OrganizationRepository,
  SubscriptionRecord,
  SubscriptionRepository,
} from '../../core/db/repositories/types.js';
import { ApiKeyModel, type ApiKeyDocument } from './ApiKey.model.js';
import {
  MembershipModel,
  type MembershipDocument,
} from './Membership.model.js';
import {
  OrganizationModel,
  type OrganizationDocument,
} from './Organization.model.js';
import {
  SubscriptionModel,
  type SubscriptionDocument,
} from './Subscription.model.js';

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

export function createOrganizationRepositories(): {
  organizations: OrganizationRepository;
  subscriptions: SubscriptionRepository;
  memberships: MembershipRepository;
  apiKeys: ApiKeyRepository;
} {
  return {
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
        if (!isValidObjectId(organizationId) || !isValidObjectId(userId)) {
          return null;
        }
        const doc = await MembershipModel.findOne({
          organizationId: new Types.ObjectId(organizationId),
          userId: new Types.ObjectId(userId),
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapMembership(doc) : null;
      },
      async findByOrgAndId(organizationId, membershipId, session) {
        if (
          !isValidObjectId(organizationId) ||
          !isValidObjectId(membershipId)
        ) {
          return null;
        }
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
              invitedBy: data.invitedBy
                ? new Types.ObjectId(data.invitedBy)
                : null,
            },
          ],
          { session: asSession(session) }
        );
        if (!doc) throw new Error('Failed to create membership');
        return mapMembership(doc);
      },
      async acceptInvitation(
        membershipId,
        organizationId,
        userId,
        joinedAt,
        session
      ) {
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
      async updateRoleAndHubs(
        organizationId,
        membershipId,
        role,
        hubIds,
        session
      ) {
        if (
          !isValidObjectId(organizationId) ||
          !isValidObjectId(membershipId)
        ) {
          return null;
        }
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
        if (
          !isValidObjectId(organizationId) ||
          !isValidObjectId(membershipId)
        ) {
          return null;
        }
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

    apiKeys: {
      async findActiveByKeyHash(keyHash) {
        const doc = await ApiKeyModel.findOne({ keyHash, revokedAt: null })
          .select('+webhookSecretEncrypted')
          .exec();
        return doc ? mapApiKey(doc) : null;
      },
      async findByOrgAndId(organizationId, apiKeyId) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(apiKeyId)) {
          return null;
        }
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
        if (!isValidObjectId(organizationId) || !isValidObjectId(apiKeyId)) {
          return null;
        }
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
  };
}
