import {
  MEMBERSHIP_STATUSES,
  PLAN_CODES,
  SUBSCRIPTION_STATUSES,
} from '@dispatchos/shared';
import type {
  ApiKeyRecord,
  ApiKeyRepository,
  MembershipRecord,
  MembershipRepository,
  OrganizationRecord,
  OrganizationRepository,
  SubscriptionRecord,
  SubscriptionRepository,
} from '../../src/core/db/repositories/types.js';
import { fakeObjectId, type TestStores } from './types.js';

export function createTestOrganizationRepositories(
  stores: Pick<
    TestStores,
    'organizations' | 'subscriptions' | 'memberships' | 'apiKeys'
  >
): {
  organizations: OrganizationRepository;
  subscriptions: SubscriptionRepository;
  memberships: MembershipRepository;
  apiKeys: ApiKeyRepository;
} {
  const { organizations, subscriptions, memberships, apiKeys } = stores;
  return {
    organizations: {
      async findById(id) {
        const o = organizations.get(id);
        return o ? { ...o, settings: { ...o.settings } } : null;
      },
      async findBySlug(slug) {
        const norm = slug.trim().toLowerCase();
        for (const o of organizations.values()) {
          if (o.slug === norm) return { ...o, settings: { ...o.settings } };
        }
        return null;
      },
      async create(data) {
        const now = new Date();
        const record: OrganizationRecord = {
          id: fakeObjectId(),
          ...data,
          createdAt: now,
          updatedAt: now,
        };
        organizations.set(record.id, record);
        return { ...record };
      },
      async updateById(id, patch) {
        const o = organizations.get(id);
        if (!o) return null;
        Object.assign(o, patch, { updatedAt: new Date() });
        return { ...o, settings: { ...o.settings } };
      },
      async updateStatus(id, status) {
        const o = organizations.get(id);
        if (!o) return null;
        o.status = status;
        o.updatedAt = new Date();
        return { ...o };
      },
      async listAll({ page, limit, status, search }) {
        let all = Array.from(organizations.values()).sort(
          (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
        );
        if (status) all = all.filter((o) => o.status === status);
        if (search?.trim()) {
          const q = search.trim().toLowerCase();
          all = all.filter(
            (o) =>
              o.name.toLowerCase().includes(q) || o.slug.toLowerCase().includes(q)
          );
        }
        const total = all.length;
        const start = (page - 1) * limit;
        return { items: all.slice(start, start + limit), total };
      },
    },
    subscriptions: {
      async createDefaultFree(organizationId, now) {
        const record: SubscriptionRecord = {
          id: fakeObjectId(),
          organizationId,
          planCode: PLAN_CODES.FREE,
          status: SUBSCRIPTION_STATUSES.ACTIVE,
          currentPeriodStart: now,
          currentPeriodEnd: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
        };
        subscriptions.set(organizationId, record);
        return { ...record };
      },
      async findByOrganizationId(organizationId) {
        const sub = subscriptions.get(organizationId);
        return sub ? { ...sub } : null;
      },
      async incrementDeliveriesCount() {
        // Tracked in Mongoose in production
      },
    },
    memberships: {
      async findByOrgAndUser(organizationId, userId) {
        for (const m of memberships.values()) {
          if (m.organizationId === organizationId && m.userId === userId) {
            return { ...m, hubIds: [...m.hubIds] };
          }
        }
        return null;
      },
      async findByOrgAndId(organizationId, membershipId) {
        const m = memberships.get(membershipId);
        if (!m || m.organizationId !== organizationId) return null;
        return { ...m, hubIds: [...m.hubIds] };
      },
      async findByUserId(userId, opts) {
        return Array.from(memberships.values())
          .filter(
            (m) =>
              m.userId === userId && (!opts?.status || m.status === opts.status)
          )
          .map((m) => ({ ...m, hubIds: [...m.hubIds] }));
      },
      async findByInviteTokenHash(tokenHash) {
        for (const m of memberships.values()) {
          if (
            m.inviteTokenHash === tokenHash &&
            m.status === MEMBERSHIP_STATUSES.INVITED
          ) {
            return { ...m, hubIds: [...m.hubIds] };
          }
        }
        return null;
      },
      async findPendingInviteByEmail(organizationId, inviteEmail) {
        const norm = inviteEmail.trim().toLowerCase();
        for (const m of memberships.values()) {
          if (
            m.organizationId === organizationId &&
            m.inviteEmail === norm &&
            m.status === MEMBERSHIP_STATUSES.INVITED
          ) {
            return { ...m, hubIds: [...m.hubIds] };
          }
        }
        return null;
      },
      async create(data) {
        const now = new Date();
        const record: MembershipRecord = {
          id: fakeObjectId(),
          ...data,
          hubIds: [...data.hubIds],
          createdAt: now,
          updatedAt: now,
        };
        memberships.set(record.id, record);
        return { ...record, hubIds: [...record.hubIds] };
      },
      async acceptInvitation(membershipId, organizationId, userId, joinedAt) {
        const m = memberships.get(membershipId);
        if (
          !m ||
          m.organizationId !== organizationId ||
          m.status !== MEMBERSHIP_STATUSES.INVITED
        ) {
          return null;
        }
        m.userId = userId;
        m.status = MEMBERSHIP_STATUSES.ACTIVE;
        m.joinedAt = joinedAt;
        m.inviteTokenHash = null;
        m.inviteExpiresAt = null;
        m.updatedAt = joinedAt;
        return { ...m, hubIds: [...m.hubIds] };
      },
      async updateRoleAndHubs(organizationId, membershipId, role, hubIds) {
        const m = memberships.get(membershipId);
        if (!m || m.organizationId !== organizationId) return null;
        m.role = role;
        m.hubIds = [...hubIds];
        m.updatedAt = new Date();
        return { ...m, hubIds: [...m.hubIds] };
      },
      async updateStatus(organizationId, membershipId, status) {
        const m = memberships.get(membershipId);
        if (!m || m.organizationId !== organizationId) return null;
        m.status = status;
        if (status === MEMBERSHIP_STATUSES.REVOKED) {
          m.inviteTokenHash = null;
          m.inviteExpiresAt = null;
        }
        m.updatedAt = new Date();
        return { ...m, hubIds: [...m.hubIds] };
      },
      async listByOrganization({ organizationId, page, limit, status, role }) {
        let all = Array.from(memberships.values()).filter(
          (m) => m.organizationId === organizationId
        );
        if (status) all = all.filter((m) => m.status === status);
        if (role) all = all.filter((m) => m.role === role);
        const total = all.length;
        const start = (page - 1) * limit;
        return {
          items: all.slice(start, start + limit).map((m) => ({ ...m })),
          total,
        };
      },
    },
    apiKeys: {
      async findActiveByKeyHash(keyHash) {
        for (const k of apiKeys.values()) {
          if (k.keyHash === keyHash && k.revokedAt === null) return { ...k };
        }
        return null;
      },
      async findByOrgAndId(organizationId, apiKeyId) {
        const k = apiKeys.get(apiKeyId);
        if (!k || k.organizationId !== organizationId) return null;
        return { ...k };
      },
      async create(data) {
        const now = new Date();
        const record: ApiKeyRecord = {
          id: fakeObjectId(),
          ...data,
          scopes: [...data.scopes],
          createdAt: now,
          updatedAt: now,
        };
        apiKeys.set(record.id, record);
        return { ...record };
      },
      async listByOrganization(organizationId) {
        return Array.from(apiKeys.values())
          .filter((k) => k.organizationId === organizationId)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .map((k) => ({ ...k }));
      },
      async touchLastUsed(id, at) {
        const k = apiKeys.get(id);
        if (k) k.lastUsedAt = at;
      },
      async revoke(organizationId, apiKeyId, revokedAt) {
        const k = apiKeys.get(apiKeyId);
        if (!k || k.organizationId !== organizationId || k.revokedAt !== null) {
          return null;
        }
        k.revokedAt = revokedAt;
        k.updatedAt = revokedAt;
        return { ...k };
      },
    },
  };
}
