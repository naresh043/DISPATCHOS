import { randomBytes } from 'node:crypto';
import { MEMBERSHIP_STATUSES, PLAN_CODES, SUBSCRIPTION_STATUSES } from '@dispatchos/shared';
import type { EmailMessage, EmailService } from '../../src/adapters/email/emailService.js';
import type {
  AuditLogRecord,
  MembershipRecord,
  OrganizationRecord,
  PasswordResetTokenRecord,
  Phase2Repositories,
  RefreshTokenRecord,
  SubscriptionRecord,
  UserRecord,
} from '../../src/repositories/types.js';

function fakeObjectId(): string {
  return randomBytes(12).toString('hex');
}

export class TestEmailService implements EmailService {
  public readonly sent: EmailMessage[] = [];
  public async sendEmail(message: EmailMessage): Promise<void> {
    this.sent.push(message);
  }
}

/**
 * TEST-ONLY in-memory repository implementation used strictly for fast offline
 * Vitest service/HTTP security tests when Docker/MongoDB is unavailable.
 * Production code ALWAYS uses createMongooseRepositories().
 */
export function createTestRepositories(): {
  repos: Phase2Repositories;
  stores: {
    users: Map<string, UserRecord>;
    refreshTokens: Map<string, RefreshTokenRecord>;
    passwordResetTokens: Map<string, PasswordResetTokenRecord>;
    organizations: Map<string, OrganizationRecord>;
    subscriptions: Map<string, SubscriptionRecord>;
    memberships: Map<string, MembershipRecord>;
    auditLogs: AuditLogRecord[];
  };
} {
  const users = new Map<string, UserRecord>();
  const refreshTokens = new Map<string, RefreshTokenRecord>();
  const passwordResetTokens = new Map<string, PasswordResetTokenRecord>();
  const organizations = new Map<string, OrganizationRecord>();
  const subscriptions = new Map<string, SubscriptionRecord>();
  const memberships = new Map<string, MembershipRecord>();
  const auditLogs: AuditLogRecord[] = [];

  // Serialize critical sections to mirror MongoDB atomic conditional updates
  const repos: Phase2Repositories = {
    users: {
      async findById(id, opts) {
        const u = users.get(id);
        if (!u) return null;
        return opts?.includePasswordHash ? { ...u } : { ...u, passwordHash: '' };
      },
      async findByNormalizedEmail(email, opts) {
        const norm = email.trim().toLowerCase();
        for (const u of users.values()) {
          if (u.normalizedEmail === norm) {
            return opts?.includePasswordHash ? { ...u } : { ...u, passwordHash: '' };
          }
        }
        return null;
      },
      async create(data) {
        const now = new Date();
        const record: UserRecord = {
          id: fakeObjectId(),
          firstName: data.firstName,
          lastName: data.lastName,
          email: data.email,
          normalizedEmail: data.normalizedEmail,
          passwordHash: data.passwordHash,
          globalRole: data.globalRole,
          phoneNumber: data.phoneNumber,
          avatarUrl: null,
          isEmailVerified: data.isEmailVerified ?? false,
          isActive: data.isActive ?? true,
          lastLoginAt: null,
          passwordChangedAt: null,
          savedAddresses: [],
          createdAt: now,
          updatedAt: now,
        };
        users.set(record.id, record);
        return { ...record };
      },
      async updateLastLogin(id, at) {
        const u = users.get(id);
        if (u) {
          u.lastLoginAt = at;
          u.updatedAt = at;
        }
      },
      async updatePassword(id, passwordHash, changedAt) {
        const u = users.get(id);
        if (u) {
          u.passwordHash = passwordHash;
          u.passwordChangedAt = changedAt;
          u.updatedAt = changedAt;
        }
      },
    },

    refreshTokens: {
      async create(data) {
        const record: RefreshTokenRecord = {
          id: fakeObjectId(),
          ...data,
          createdAt: new Date(),
        };
        refreshTokens.set(record.tokenHash, record);
        return { ...record };
      },
      async findByTokenHash(tokenHash) {
        const rt = refreshTokens.get(tokenHash);
        return rt ? { ...rt } : null;
      },
      async consumeActiveToken(tokenHash, replacedByTokenHash, revokedAt) {
        const rt = refreshTokens.get(tokenHash);
        if (!rt || rt.revokedAt !== null || rt.expiresAt <= revokedAt) {
          return null;
        }
        rt.revokedAt = revokedAt;
        rt.replacedByTokenHash = replacedByTokenHash;
        return { ...rt };
      },
      async revokeFamily(familyId, revokedAt) {
        let count = 0;
        for (const rt of refreshTokens.values()) {
          if (rt.familyId === familyId && rt.revokedAt === null) {
            rt.revokedAt = revokedAt;
            count += 1;
          }
        }
        return count;
      },
      async revokeAllForUser(userId, revokedAt) {
        let count = 0;
        for (const rt of refreshTokens.values()) {
          if (rt.userId === userId && rt.revokedAt === null) {
            rt.revokedAt = revokedAt;
            count += 1;
          }
        }
        return count;
      },
    },

    passwordResetTokens: {
      async create(data) {
        const record: PasswordResetTokenRecord = {
          id: fakeObjectId(),
          userId: data.userId,
          tokenHash: data.tokenHash,
          expiresAt: data.expiresAt,
          usedAt: null,
          createdAt: new Date(),
        };
        passwordResetTokens.set(record.tokenHash, record);
        return { ...record };
      },
      async invalidateAllForUser(userId, usedAt) {
        for (const tok of passwordResetTokens.values()) {
          if (tok.userId === userId && tok.usedAt === null) {
            tok.usedAt = usedAt;
          }
        }
      },
      async consumeValidToken(tokenHash, now) {
        const tok = passwordResetTokens.get(tokenHash);
        if (!tok || tok.usedAt !== null || tok.expiresAt <= now) {
          return null;
        }
        tok.usedAt = now;
        return { ...tok };
      },
    },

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

    auditLogs: {
      async append(entry) {
        const record: AuditLogRecord = {
          id: fakeObjectId(),
          ...entry,
          createdAt: new Date(),
        };
        auditLogs.unshift(record);
        return { ...record };
      },
      async list({ page, limit, organizationId, actorUserId, action }) {
        let all = [...auditLogs];
        if (organizationId) {
          all = all.filter((l) => l.organizationId === organizationId);
        }
        if (actorUserId) {
          all = all.filter((l) => l.actorUserId === actorUserId);
        }
        if (action?.trim()) {
          all = all.filter((l) => l.action === action.trim());
        }
        const total = all.length;
        const start = (page - 1) * limit;
        return { items: all.slice(start, start + limit), total };
      },
    },

    async runInTransaction<T>(fn: () => Promise<T>): Promise<T> {
      return fn();
    },
  };

  return {
    repos,
    stores: {
      users,
      refreshTokens,
      passwordResetTokens,
      organizations,
      subscriptions,
      memberships,
      auditLogs,
    },
  };
}
