import type {
  GlobalRole,
  MembershipStatus,
  OrganizationSettings,
  OrganizationStatus,
  OrganizationType,
  PlanCode,
  SubscriptionStatus,
  TenantRole,
} from '@dispatchos/shared';

export type DbSession = unknown;

export interface UserRecord {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  normalizedEmail: string;
  passwordHash: string;
  globalRole: GlobalRole;
  phoneNumber: string;
  avatarUrl: string | null;
  isEmailVerified: boolean;
  isActive: boolean;
  lastLoginAt: Date | null;
  passwordChangedAt: Date | null;
  savedAddresses: Array<{
    id: string;
    label: string;
    address: string;
    location: { type: 'Point'; coordinates: [number, number] };
  }>;
  createdAt: Date;
  updatedAt: Date;
}

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  familyId: string;
  replacedByTokenHash: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
  userAgent: string;
  ipAddress: string;
  createdAt: Date;
}

export interface PasswordResetTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

export interface OrganizationRecord {
  id: string;
  name: string;
  slug: string;
  organizationType: OrganizationType;
  status: OrganizationStatus;
  ownerId: string;
  contactEmail: string | null;
  phoneNumber: string | null;
  address: string | null;
  timezone: string;
  currency: string;
  settings: OrganizationSettings;
  createdAt: Date;
  updatedAt: Date;
}

export interface SubscriptionRecord {
  id: string;
  organizationId: string;
  planCode: PlanCode;
  status: SubscriptionStatus;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
}

export interface MembershipRecord {
  id: string;
  organizationId: string;
  userId: string | null;
  role: TenantRole;
  status: MembershipStatus;
  hubIds: string[];
  invitedBy: string | null;
  inviteEmail: string | null;
  inviteTokenHash: string | null;
  inviteExpiresAt: Date | null;
  joinedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuditLogRecord {
  id: string;
  actorUserId: string | null;
  organizationId: string | null;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata: Record<string, unknown>;
  ipAddress: string;
  userAgent: string;
  requestId: string;
  createdAt: Date;
}

export interface Paginated<T> {
  items: T[];
  total: number;
}

export interface UserRepository {
  findById(id: string, opts?: { includePasswordHash?: boolean; session?: DbSession }): Promise<UserRecord | null>;
  findByNormalizedEmail(email: string, opts?: { includePasswordHash?: boolean; session?: DbSession }): Promise<UserRecord | null>;
  create(
    data: {
      firstName: string;
      lastName: string;
      email: string;
      normalizedEmail: string;
      passwordHash: string;
      globalRole: GlobalRole;
      phoneNumber: string;
      isEmailVerified?: boolean;
      isActive?: boolean;
    },
    session?: DbSession
  ): Promise<UserRecord>;
  updateLastLogin(id: string, at: Date, session?: DbSession): Promise<void>;
  updatePassword(id: string, passwordHash: string, changedAt: Date, session?: DbSession): Promise<void>;
}

export interface RefreshTokenRepository {
  create(
    data: Omit<RefreshTokenRecord, 'id' | 'createdAt'>,
    session?: DbSession
  ): Promise<RefreshTokenRecord>;
  findByTokenHash(tokenHash: string, session?: DbSession): Promise<RefreshTokenRecord | null>;
  /**
   * Atomically marks an active (unrevoked, unexpired) refresh token as revoked
   * and records replacedByTokenHash. Returns the updated record if claimed, or
   * null if another request already revoked/rotated it (prevents double-spend races).
   */
  consumeActiveToken(
    tokenHash: string,
    replacedByTokenHash: string,
    revokedAt: Date,
    session?: DbSession
  ): Promise<RefreshTokenRecord | null>;
  revokeFamily(familyId: string, revokedAt: Date, session?: DbSession): Promise<number>;
  revokeAllForUser(userId: string, revokedAt: Date, session?: DbSession): Promise<number>;
}

export interface PasswordResetTokenRepository {
  create(
    data: { userId: string; tokenHash: string; expiresAt: Date },
    session?: DbSession
  ): Promise<PasswordResetTokenRecord>;
  invalidateAllForUser(userId: string, usedAt: Date, session?: DbSession): Promise<void>;
  consumeValidToken(
    tokenHash: string,
    now: Date,
    session?: DbSession
  ): Promise<PasswordResetTokenRecord | null>;
}

export interface OrganizationRepository {
  findById(id: string, session?: DbSession): Promise<OrganizationRecord | null>;
  findBySlug(slug: string, session?: DbSession): Promise<OrganizationRecord | null>;
  create(
    data: {
      name: string;
      slug: string;
      organizationType: OrganizationType;
      status: OrganizationStatus;
      ownerId: string;
      contactEmail: string | null;
      phoneNumber: string | null;
      address: string | null;
      timezone: string;
      currency: string;
      settings: OrganizationSettings;
    },
    session?: DbSession
  ): Promise<OrganizationRecord>;
  updateById(
    id: string,
    patch: Partial<{
      name: string;
      organizationType: OrganizationType;
      contactEmail: string | null;
      phoneNumber: string | null;
      address: string | null;
      timezone: string;
      currency: string;
      settings: OrganizationSettings;
    }>,
    session?: DbSession
  ): Promise<OrganizationRecord | null>;
  updateStatus(
    id: string,
    status: OrganizationStatus,
    session?: DbSession
  ): Promise<OrganizationRecord | null>;
  listAll(params: {
    page: number;
    limit: number;
    status?: OrganizationStatus;
    search?: string;
  }): Promise<Paginated<OrganizationRecord>>;
}

export interface SubscriptionRepository {
  createDefaultFree(organizationId: string, now: Date, session?: DbSession): Promise<SubscriptionRecord>;
  findByOrganizationId(organizationId: string, session?: DbSession): Promise<SubscriptionRecord | null>;
}

export interface MembershipRepository {
  findByOrgAndUser(
    organizationId: string,
    userId: string,
    session?: DbSession
  ): Promise<MembershipRecord | null>;
  findByOrgAndId(
    organizationId: string,
    membershipId: string,
    session?: DbSession
  ): Promise<MembershipRecord | null>;
  findByUserId(userId: string, opts?: { status?: MembershipStatus; session?: DbSession }): Promise<MembershipRecord[]>;
  findByInviteTokenHash(tokenHash: string, session?: DbSession): Promise<MembershipRecord | null>;
  findPendingInviteByEmail(
    organizationId: string,
    inviteEmail: string,
    session?: DbSession
  ): Promise<MembershipRecord | null>;
  create(
    data: {
      organizationId: string;
      userId: string | null;
      role: TenantRole;
      status: MembershipStatus;
      hubIds: string[];
      invitedBy: string | null;
      inviteEmail: string | null;
      inviteTokenHash: string | null;
      inviteExpiresAt: Date | null;
      joinedAt: Date | null;
    },
    session?: DbSession
  ): Promise<MembershipRecord>;
  acceptInvitation(
    membershipId: string,
    organizationId: string,
    userId: string,
    joinedAt: Date,
    session?: DbSession
  ): Promise<MembershipRecord | null>;
  updateRoleAndHubs(
    organizationId: string,
    membershipId: string,
    role: TenantRole,
    hubIds: string[],
    session?: DbSession
  ): Promise<MembershipRecord | null>;
  listByOrganization(params: {
    organizationId: string;
    page: number;
    limit: number;
    status?: MembershipStatus;
    role?: TenantRole;
  }): Promise<Paginated<MembershipRecord>>;
}

export interface AuditLogRepository {
  append(
    entry: Omit<AuditLogRecord, 'id' | 'createdAt'>,
    session?: DbSession
  ): Promise<AuditLogRecord>;
  list(params: {
    page: number;
    limit: number;
    organizationId?: string;
    actorUserId?: string;
    action?: string;
  }): Promise<Paginated<AuditLogRecord>>;
}

export interface Phase2Repositories {
  users: UserRepository;
  refreshTokens: RefreshTokenRepository;
  passwordResetTokens: PasswordResetTokenRepository;
  organizations: OrganizationRepository;
  subscriptions: SubscriptionRepository;
  memberships: MembershipRepository;
  auditLogs: AuditLogRepository;
  runInTransaction<T>(fn: (session?: DbSession) => Promise<T>): Promise<T>;
}
