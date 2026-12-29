import { randomBytes } from 'node:crypto';
import {
  MEMBERSHIP_STATUSES,
  PLAN_CODES,
  SUBSCRIPTION_STATUSES,
  isPointInPolygon,
} from '@dispatchos/shared';
import type { EmailMessage, EmailService } from '../../src/adapters/email/emailService.js';
import type {
  ApiKeyRecord,
  AuditLogRecord,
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
    hubs: Map<string, HubRecord>;
    zones: Map<string, DeliveryZoneRecord>;
    vehicles: Map<string, VehicleRecord>;
    drivers: Map<string, DriverRecord>;
    deliveries: Map<string, DeliveryRecord>;
    apiKeys: Map<string, ApiKeyRecord>;
    idempotencyKeys: Map<string, IdempotencyKeyRecord>;
    outboxEvents: OutboxEventRecord[];
    assignments: Map<string, DeliveryAssignmentRecord>;
  };
} {
  const users = new Map<string, UserRecord>();
  const refreshTokens = new Map<string, RefreshTokenRecord>();
  const passwordResetTokens = new Map<string, PasswordResetTokenRecord>();
  const organizations = new Map<string, OrganizationRecord>();
  const subscriptions = new Map<string, SubscriptionRecord>();
  const memberships = new Map<string, MembershipRecord>();
  const auditLogs: AuditLogRecord[] = [];
  const hubs = new Map<string, HubRecord>();
  const zones = new Map<string, DeliveryZoneRecord>();
  const vehicles = new Map<string, VehicleRecord>();
  const drivers = new Map<string, DriverRecord>();
  const deliveries = new Map<string, DeliveryRecord>();
  const apiKeys = new Map<string, ApiKeyRecord>();
  const idempotencyKeys = new Map<string, IdempotencyKeyRecord>();
  const outboxEvents: OutboxEventRecord[] = [];
  const assignments = new Map<string, DeliveryAssignmentRecord>();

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

    hubs: {
      async findByOrgAndId(organizationId, hubId) {
        const h = hubs.get(hubId);
        if (!h || h.organizationId !== organizationId) return null;
        return { ...h, location: { ...h.location, coordinates: [...h.location.coordinates] } };
      },
      async findByOrgAndCode(organizationId, code) {
        const norm = code.trim().toUpperCase();
        for (const h of hubs.values()) {
          if (h.organizationId === organizationId && h.code === norm) {
            return { ...h, location: { ...h.location, coordinates: [...h.location.coordinates] } };
          }
        }
        return null;
      },
      async create(data) {
        const now = new Date();
        const record: HubRecord = {
          id: fakeObjectId(),
          ...data,
          code: data.code.trim().toUpperCase(),
          createdAt: now,
          updatedAt: now,
        };
        hubs.set(record.id, record);
        return { ...record };
      },
      async updateByOrgAndId(organizationId, hubId, patch) {
        const h = hubs.get(hubId);
        if (!h || h.organizationId !== organizationId) return null;
        Object.assign(h, patch, { updatedAt: new Date() });
        return { ...h };
      },
      async listByOrganization({ organizationId, page, limit, allowedHubIds, isActive, search }) {
        let all = Array.from(hubs.values()).filter((h) => h.organizationId === organizationId);
        if (allowedHubIds) all = all.filter((h) => allowedHubIds.includes(h.id));
        if (typeof isActive === 'boolean') all = all.filter((h) => h.isActive === isActive);
        if (search?.trim()) {
          const q = search.trim().toLowerCase();
          all = all.filter(
            (h) =>
              h.name.toLowerCase().includes(q) ||
              h.code.toLowerCase().includes(q) ||
              h.address.toLowerCase().includes(q)
          );
        }
        all.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        const start = (page - 1) * limit;
        return { items: all.slice(start, start + limit), total: all.length };
      },
    },

    zones: {
      async findByOrgAndId(organizationId, zoneId) {
        const z = zones.get(zoneId);
        if (!z || z.organizationId !== organizationId) return null;
        return { ...z };
      },
      async create(data) {
        const now = new Date();
        const record: DeliveryZoneRecord = {
          id: fakeObjectId(),
          ...data,
          createdAt: now,
          updatedAt: now,
        };
        zones.set(record.id, record);
        return { ...record };
      },
      async updateByOrgAndId(organizationId, zoneId, patch) {
        const z = zones.get(zoneId);
        if (!z || z.organizationId !== organizationId) return null;
        Object.assign(z, patch, { updatedAt: new Date() });
        return { ...z };
      },
      async listByOrganization({ organizationId, page, limit, allowedHubIds, hubId, isActive }) {
        let all = Array.from(zones.values()).filter((z) => z.organizationId === organizationId);
        if (hubId) all = all.filter((z) => z.hubId === hubId);
        else if (allowedHubIds) all = all.filter((z) => allowedHubIds.includes(z.hubId));
        if (typeof isActive === 'boolean') all = all.filter((z) => z.isActive === isActive);
        all.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        const start = (page - 1) * limit;
        return { items: all.slice(start, start + limit), total: all.length };
      },
      async findContainingPoint(organizationId, point) {
        const candidates = Array.from(zones.values())
          .filter(
            (z) =>
              z.organizationId === organizationId &&
              z.isActive &&
              isPointInPolygon(point, z.geometry)
          )
          .sort((a, b) => a.slaMinutes - b.slaMinutes || a.createdAt.getTime() - b.createdAt.getTime());
        return candidates[0] ? { ...candidates[0] } : null;
      },
    },

    vehicles: {
      async findByOrgAndId(organizationId, vehicleId) {
        const v = vehicles.get(vehicleId);
        if (!v || v.organizationId !== organizationId) return null;
        return { ...v };
      },
      async findByOrgAndPlate(organizationId, plateNumber) {
        const norm = plateNumber.trim().toUpperCase();
        for (const v of vehicles.values()) {
          if (v.organizationId === organizationId && v.plateNumber === norm) return { ...v };
        }
        return null;
      },
      async create(data) {
        const now = new Date();
        const record: VehicleRecord = {
          id: fakeObjectId(),
          ...data,
          plateNumber: data.plateNumber.trim().toUpperCase(),
          createdAt: now,
          updatedAt: now,
        };
        vehicles.set(record.id, record);
        return { ...record };
      },
      async updateByOrgAndId(organizationId, vehicleId, patch) {
        const v = vehicles.get(vehicleId);
        if (!v || v.organizationId !== organizationId) return null;
        Object.assign(v, patch, { updatedAt: new Date() });
        return { ...v };
      },
      async listByOrganization({ organizationId, page, limit, status, type }) {
        let all = Array.from(vehicles.values()).filter((v) => v.organizationId === organizationId);
        if (status) all = all.filter((v) => v.status === status);
        if (type) all = all.filter((v) => v.type === type);
        all.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        const start = (page - 1) * limit;
        return { items: all.slice(start, start + limit), total: all.length };
      },
    },

    drivers: {
      async findByOrgAndId(organizationId, driverId) {
        const d = drivers.get(driverId);
        if (!d || d.organizationId !== organizationId) return null;
        return { ...d };
      },
      async findByOrgAndUser(organizationId, userId) {
        for (const d of drivers.values()) {
          if (d.organizationId === organizationId && d.userId === userId) return { ...d };
        }
        return null;
      },
      async create(data) {
        const now = new Date();
        const record: DriverRecord = {
          id: fakeObjectId(),
          ...data,
          createdAt: now,
          updatedAt: now,
        };
        drivers.set(record.id, record);
        return { ...record };
      },
      async updateByOrgAndId(organizationId, driverId, patch) {
        const d = drivers.get(driverId);
        if (!d || d.organizationId !== organizationId) return null;
        Object.assign(d, patch, { updatedAt: new Date() });
        return { ...d };
      },
      async adjustCounters(organizationId, driverId, delta) {
        const d = drivers.get(driverId);
        if (!d || d.organizationId !== organizationId) return null;
        if (delta.pendingOfferDelta) {
          d.pendingOfferCount = Math.max(0, d.pendingOfferCount + delta.pendingOfferDelta);
        }
        if (delta.activeDeliveryDelta) {
          d.activeDeliveryCount = Math.max(
            0,
            d.activeDeliveryCount + delta.activeDeliveryDelta
          );
        }
        d.updatedAt = new Date();
        return { ...d };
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
        let all = Array.from(drivers.values()).filter((d) => d.organizationId === organizationId);
        if (hubId) all = all.filter((d) => d.hubId === hubId);
        else if (allowedHubIds) all = all.filter((d) => allowedHubIds.includes(d.hubId));
        if (availabilityStatus) all = all.filter((d) => d.availabilityStatus === availabilityStatus);
        if (typeof isVerified === 'boolean') all = all.filter((d) => d.isVerified === isVerified);
        all.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        const start = (page - 1) * limit;
        return { items: all.slice(start, start + limit), total: all.length };
      },
    },

    deliveries: {
      async findByOrgAndId(organizationId, deliveryId) {
        const d = deliveries.get(deliveryId);
        if (!d || d.organizationId !== organizationId) return null;
        return { ...d, statusHistory: [...d.statusHistory] };
      },
      async findByCustomerAndId(customerId, deliveryId) {
        const d = deliveries.get(deliveryId);
        if (!d || d.customerId !== customerId) return null;
        return { ...d, statusHistory: [...d.statusHistory] };
      },
      async findByTrackingToken(trackingToken) {
        for (const d of deliveries.values()) {
          if (d.trackingToken === trackingToken) {
            return { ...d, statusHistory: [...d.statusHistory] };
          }
        }
        return null;
      },
      async findByOrgAndExternalRef(organizationId, externalReferenceId) {
        for (const d of deliveries.values()) {
          if (
            d.organizationId === organizationId &&
            d.externalReferenceId === externalReferenceId
          ) {
            return { ...d, statusHistory: [...d.statusHistory] };
          }
        }
        return null;
      },
      async create(data) {
        const now = new Date();
        const record: DeliveryRecord = {
          id: fakeObjectId(),
          ...data,
          statusHistory: [...data.statusHistory],
          createdAt: now,
          updatedAt: now,
        };
        deliveries.set(record.id, record);
        return { ...record, statusHistory: [...record.statusHistory] };
      },
      async transitionStatus({
        organizationId,
        deliveryId,
        expectedCurrentStatus,
        toStatus,
        historyEntry,
        assignedDriverId,
        deliveredAt,
      }) {
        const d = deliveries.get(deliveryId);
        if (
          !d ||
          d.organizationId !== organizationId ||
          d.deliveryStatus !== expectedCurrentStatus
        ) {
          return null;
        }
        d.deliveryStatus = toStatus;
        if (assignedDriverId !== undefined) d.assignedDriverId = assignedDriverId;
        if (deliveredAt !== undefined) d.deliveredAt = deliveredAt;
        d.statusHistory.push(historyEntry);
        d.updatedAt = new Date();
        return { ...d, statusHistory: [...d.statusHistory] };
      },
      async setRating({ customerId, deliveryId, rating }) {
        const d = deliveries.get(deliveryId);
        if (!d || d.customerId !== customerId || d.deliveryStatus !== 'DELIVERED') {
          return null;
        }
        d.rating = rating;
        d.updatedAt = new Date();
        return { ...d, statusHistory: [...d.statusHistory] };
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
        let all = Array.from(deliveries.values());
        if (organizationId) all = all.filter((d) => d.organizationId === organizationId);
        if (hubId) all = all.filter((d) => d.hubId === hubId);
        else if (allowedHubIds) all = all.filter((d) => allowedHubIds.includes(d.hubId));
        if (assignedDriverId) all = all.filter((d) => d.assignedDriverId === assignedDriverId);
        else if (driverId) all = all.filter((d) => d.assignedDriverId === driverId);
        if (customerId) all = all.filter((d) => d.customerId === customerId);
        if (status) all = all.filter((d) => d.deliveryStatus === status);
        if (paymentStatus) all = all.filter((d) => d.paymentStatus === paymentStatus);
        if (fromDate) all = all.filter((d) => d.createdAt >= fromDate);
        if (toDate) all = all.filter((d) => d.createdAt <= toDate);
        if (search?.trim()) {
          const q = search.trim().toLowerCase();
          all = all.filter(
            (d) =>
              d.trackingToken.toLowerCase().includes(q) ||
              (d.externalReferenceId?.toLowerCase().includes(q) ?? false) ||
              d.pickup.address.toLowerCase().includes(q) ||
              d.dropoff.address.toLowerCase().includes(q) ||
              d.dropoff.contactName.toLowerCase().includes(q)
          );
        }
        all.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        const start = (page - 1) * limit;
        return {
          items: all.slice(start, start + limit).map((d) => ({ ...d, statusHistory: [...d.statusHistory] })),
          total: all.length,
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
        if (!k || k.organizationId !== organizationId || k.revokedAt !== null) return null;
        k.revokedAt = revokedAt;
        k.updatedAt = revokedAt;
        return { ...k };
      },
    },

    idempotencyKeys: {
      async find(scope, key) {
        const r = idempotencyKeys.get(`${scope}:${key}`);
        return r ? { ...r } : null;
      },
      async save(record) {
        const full: IdempotencyKeyRecord = { ...record, createdAt: new Date() };
        idempotencyKeys.set(`${record.scope}:${record.key}`, full);
        return { ...full };
      },
    },

    outboxEvents: {
      async append(event) {
        const record: OutboxEventRecord = {
          id: fakeObjectId(),
          ...event,
          status: 'PENDING',
          attempts: 0,
          lastError: null,
          processedAt: null,
          createdAt: new Date(),
        };
        outboxEvents.unshift(record);
        return { ...record };
      },
      async listByOrganization(organizationId, limit = 50) {
        return outboxEvents
          .filter((e) => e.organizationId === organizationId)
          .slice(0, limit);
      },
    },

    assignments: {
      async findByOrgAndId(organizationId, assignmentId) {
        const a = assignments.get(assignmentId);
        if (!a || a.organizationId !== organizationId) return null;
        return { ...a };
      },
      async findActiveOfferedByDelivery(organizationId, deliveryId) {
        for (const a of assignments.values()) {
          if (
            a.organizationId === organizationId &&
            a.deliveryId === deliveryId &&
            a.status === 'OFFERED'
          ) {
            return { ...a };
          }
        }
        return null;
      },
      async findActiveAcceptedByDelivery(organizationId, deliveryId) {
        for (const a of assignments.values()) {
          if (
            a.organizationId === organizationId &&
            a.deliveryId === deliveryId &&
            a.status === 'ACCEPTED'
          ) {
            return { ...a };
          }
        }
        return null;
      },
      async findExpiredOffered(now, limit = 50) {
        return Array.from(assignments.values())
          .filter((a) => a.status === 'OFFERED' && a.expiresAt <= now)
          .sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime())
          .slice(0, limit)
          .map((a) => ({ ...a }));
      },
      async listByDelivery(organizationId, deliveryId) {
        return Array.from(assignments.values())
          .filter((a) => a.organizationId === organizationId && a.deliveryId === deliveryId)
          .sort((a, b) => a.attemptNumber - b.attemptNumber)
          .map((a) => ({ ...a }));
      },
      async listByDriver(organizationId, driverId, statuses) {
        return Array.from(assignments.values())
          .filter(
            (a) =>
              a.organizationId === organizationId &&
              a.driverId === driverId &&
              (!statuses || statuses.includes(a.status))
          )
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .map((a) => ({ ...a }));
      },
      async listOfferedByOrganization(organizationId) {
        return Array.from(assignments.values())
          .filter((a) => a.organizationId === organizationId && a.status === 'OFFERED')
          .sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime())
          .map((a) => ({ ...a }));
      },
      async create(data) {
        // Mirror MongoDB partial unique indexes on OFFERED and ACCEPTED per deliveryId
        if (data.status === 'OFFERED' || data.status === 'ACCEPTED') {
          for (const existing of assignments.values()) {
            if (
              existing.deliveryId === data.deliveryId &&
              existing.status === data.status
            ) {
              const dupErr = new Error(
                `Duplicate ${data.status} assignment for delivery ${data.deliveryId}`
              );
              (dupErr as { code?: number }).code = 11000;
              throw dupErr;
            }
          }
        }
        const now = new Date();
        const record: DeliveryAssignmentRecord = {
          id: fakeObjectId(),
          ...data,
          createdAt: now,
          updatedAt: now,
        };
        assignments.set(record.id, record);
        return { ...record };
      },
      async transitionStatus({
        organizationId,
        assignmentId,
        expectedStatus,
        toStatus,
        respondedAt,
        rejectionReason,
      }) {
        const a = assignments.get(assignmentId);
        if (!a || a.organizationId !== organizationId || a.status !== expectedStatus) {
          return null;
        }
        a.status = toStatus;
        if (respondedAt !== undefined) a.respondedAt = respondedAt;
        if (rejectionReason !== undefined) a.rejectionReason = rejectionReason;
        a.updatedAt = new Date();
        return { ...a };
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
      hubs,
      zones,
      vehicles,
      drivers,
      deliveries,
      apiKeys,
      idempotencyKeys,
      outboxEvents,
      assignments,
    },
  };
}
