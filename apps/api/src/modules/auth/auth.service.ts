import { randomUUID } from 'node:crypto';
import {
  ERROR_CODES,
  GLOBAL_ROLES,
  MEMBERSHIP_STATUSES,
  ORGANIZATION_STATUSES,
  ORGANIZATION_TYPES,
  type AuthSessionDto,
  type AuthTokenResponseDto,
  type ForgotPasswordInput,
  type LoginInput,
  type OrganizationSummaryDto,
  type RegisterInput,
  type ResetPasswordInput,
  TENANT_ROLES,
  resolveEffectivePermissions,
} from '@dispatchos/shared';
import type { EmailService } from '../../core/adapters/email/emailService.js';
import type { AppEnv } from '../../core/config/env.js';
import {
  slugifyOrganizationName,
  splitFullName,
  toOrganizationSummaryDto,
  toUserDto,
} from '../../core/db/mappers.js';
import type {
  MembershipRecord,
  Phase2Repositories,
  UserRecord,
} from '../../core/db/repositories/types.js';
import { AppError } from '../../core/utils/AppError.js';
import {
  generateOpaqueToken,
  hashPassword,
  parseDurationToMs,
  sha256Hex,
  verifyPassword,
} from '../../core/utils/crypto.js';
import { signAccessToken } from '../../core/utils/jwt.js';

export interface RequestMeta {
  ipAddress: string;
  userAgent: string;
  requestId: string;
}

export interface AuthResultWithCookie extends AuthTokenResponseDto {
  rawRefreshToken: string;
}

// Dummy Argon2id hash generated lazily to mitigate timing differences on unknown email login
let dummyPasswordHashPromise: Promise<string> | null = null;
function getDummyPasswordHash(): Promise<string> {
  if (!dummyPasswordHashPromise) {
    dummyPasswordHashPromise = hashPassword('__dispatchos_timing_guard_password__');
  }
  return dummyPasswordHashPromise;
}

export class AuthService {
  private readonly env: AppEnv;
  private readonly repos: Phase2Repositories;
  private readonly emailService: EmailService;

  constructor(options: {
    env: AppEnv;
    repos: Phase2Repositories;
    emailService: EmailService;
  }) {
    this.env = options.env;
    this.repos = options.repos;
    this.emailService = options.emailService;
  }

  private refreshExpiresAt(now: Date): Date {
    const ttlMs = parseDurationToMs(
      this.env.JWT_REFRESH_EXPIRES_IN,
      7 * 24 * 60 * 60 * 1000
    );
    return new Date(now.getTime() + ttlMs);
  }

  private async buildSession(
    user: UserRecord,
    preferredOrgId?: string | null
  ): Promise<AuthSessionDto> {
    const memberships = await this.repos.memberships.findByUserId(user.id, {
      status: MEMBERSHIP_STATUSES.ACTIVE,
    });

    const availableOrganizations: OrganizationSummaryDto[] = [];
    const orgMembershipMap = new Map<string, MembershipRecord>();

    for (const membership of memberships) {
      const org = await this.repos.organizations.findById(membership.organizationId);
      if (!org) continue;
      availableOrganizations.push(toOrganizationSummaryDto(org, membership));
      orgMembershipMap.set(org.id, membership);
    }

    let activeOrganization: OrganizationSummaryDto | null = null;
    if (preferredOrgId) {
      const candidate = availableOrganizations.find(
        (org) => org.id === preferredOrgId && org.status !== ORGANIZATION_STATUSES.SUSPENDED
      );
      activeOrganization = candidate ?? null;
    }
    if (!activeOrganization) {
      activeOrganization =
        availableOrganizations.find(
          (org) => org.status !== ORGANIZATION_STATUSES.SUSPENDED
        ) ?? null;
    }

    const activeMembership = activeOrganization
      ? orgMembershipMap.get(activeOrganization.id) ?? null
      : null;

    const tenantRole = activeMembership?.role ?? null;
    const permissions = resolveEffectivePermissions({
      globalRole: user.globalRole,
      tenantRole,
    });

    return {
      user: toUserDto(user),
      activeOrganizationId: activeOrganization?.id ?? null,
      activeOrganization,
      tenantRole,
      hubIds: activeMembership?.hubIds ?? [],
      permissions,
      availableOrganizations,
    };
  }

  private async issueSessionTokens(
    user: UserRecord,
    preferredOrgId: string | null,
    meta: RequestMeta,
    existingFamilyId?: string
  ): Promise<AuthResultWithCookie> {
    const now = new Date();
    const session = await this.buildSession(user, preferredOrgId);
    const { token: accessToken, expiresInSeconds } = signAccessToken(
      {
        userId: user.id,
        globalRole: user.globalRole,
        activeOrganizationId: session.activeOrganizationId,
      },
      this.env
    );

    const rawRefreshToken = generateOpaqueToken(32);
    const tokenHash = sha256Hex(rawRefreshToken);
    const familyId = existingFamilyId ?? randomUUID();

    await this.repos.refreshTokens.create({
      userId: user.id,
      tokenHash,
      familyId,
      replacedByTokenHash: null,
      expiresAt: this.refreshExpiresAt(now),
      revokedAt: null,
      userAgent: meta.userAgent,
      ipAddress: meta.ipAddress,
    });

    return {
      accessToken,
      expiresInSeconds,
      session,
      rawRefreshToken,
    };
  }

  public async register(
    input: RegisterInput,
    meta: RequestMeta
  ): Promise<AuthResultWithCookie> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const existing = await this.repos.users.findByNormalizedEmail(normalizedEmail);
    if (existing) {
      throw new AppError({
        code: ERROR_CODES.EMAIL_ALREADY_EXISTS,
        message: 'An account with this email address already exists',
      });
    }

    const nameParts = input.firstName
      ? { firstName: input.firstName.trim(), lastName: (input.lastName ?? '').trim() }
      : splitFullName(input.name ?? 'User');

    const passwordHash = await hashPassword(input.password);
    const now = new Date();

    const { user, orgId } = await this.repos.runInTransaction(async (session) => {
      // Never allow public registration to assign SUPER_ADMIN
      const createdUser = await this.repos.users.create(
        {
          firstName: nameParts.firstName,
          lastName: nameParts.lastName,
          email: input.email.trim(),
          normalizedEmail,
          passwordHash,
          globalRole: GLOBAL_ROLES.USER,
          phoneNumber: input.phone.trim(),
          isEmailVerified: false,
          isActive: true,
        },
        session
      );

      let createdOrgId: string | null = null;
      if (input.accountType === 'BUSINESS_OWNER' && input.organizationName) {
        const slug =
          input.organizationSlug ?? slugifyOrganizationName(input.organizationName);
        const existingOrg = await this.repos.organizations.findBySlug(slug, session);
        if (existingOrg) {
          throw new AppError({
            code: ERROR_CODES.SLUG_ALREADY_EXISTS,
            message: `Organization slug "${slug}" is already taken`,
          });
        }

        const createdOrg = await this.repos.organizations.create(
          {
            name: input.organizationName.trim(),
            slug,
            organizationType: ORGANIZATION_TYPES.LOGISTICS,
            status: ORGANIZATION_STATUSES.ACTIVE,
            ownerId: createdUser.id,
            contactEmail: normalizedEmail,
            phoneNumber: input.phone.trim(),
            address: null,
            timezone: 'Asia/Kolkata',
            currency: 'INR',
            settings: {
              currency: 'INR',
              timezone: 'Asia/Kolkata',
              operatingHours: { open: '08:00', close: '22:00' },
              requirePhotoPod: false,
              requireOtpPod: true,
            },
          },
          session
        );

        createdOrgId = createdOrg.id;

        await this.repos.memberships.create(
          {
            organizationId: createdOrg.id,
            userId: createdUser.id,
            role: TENANT_ROLES.BUSINESS_OWNER,
            status: MEMBERSHIP_STATUSES.ACTIVE,
            hubIds: [],
            invitedBy: createdUser.id,
            inviteEmail: null,
            inviteTokenHash: null,
            inviteExpiresAt: null,
            joinedAt: now,
          },
          session
        );

        await this.repos.subscriptions.createDefaultFree(createdOrg.id, now, session);

        await this.repos.auditLogs.append(
          {
            actorUserId: createdUser.id,
            organizationId: createdOrg.id,
            actorRole: TENANT_ROLES.BUSINESS_OWNER,
            action: 'ORGANIZATION_CREATED',
            resourceType: 'Organization',
            resourceId: createdOrg.id,
            metadata: { slug: createdOrg.slug, source: 'registration' },
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            requestId: meta.requestId,
          },
          session
        );
      }

      await this.repos.auditLogs.append(
        {
          actorUserId: createdUser.id,
          organizationId: createdOrgId,
          actorRole: createdUser.globalRole,
          action: 'AUTH_REGISTER',
          resourceType: 'User',
          resourceId: createdUser.id,
          metadata: { accountType: input.accountType },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          requestId: meta.requestId,
        },
        session
      );

      return { user: createdUser, orgId: createdOrgId };
    });

    return this.issueSessionTokens(user, orgId, meta);
  }

  public async login(
    input: LoginInput,
    meta: RequestMeta
  ): Promise<AuthResultWithCookie> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const user = await this.repos.users.findByNormalizedEmail(normalizedEmail, {
      includePasswordHash: true,
    });

    if (!user) {
      // Constant-time-like guard against email enumeration
      await verifyPassword(await getDummyPasswordHash(), input.password);
      throw new AppError({
        code: ERROR_CODES.AUTH_INVALID_CREDENTIALS,
        message: 'Invalid email or password',
      });
    }

    const passwordValid = await verifyPassword(user.passwordHash, input.password);
    if (!passwordValid) {
      await this.repos.auditLogs.append({
        actorUserId: user.id,
        organizationId: null,
        actorRole: user.globalRole,
        action: 'AUTH_LOGIN_FAILED',
        resourceType: 'User',
        resourceId: user.id,
        metadata: { reason: 'invalid_password' },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        requestId: meta.requestId,
      });
      throw new AppError({
        code: ERROR_CODES.AUTH_INVALID_CREDENTIALS,
        message: 'Invalid email or password',
      });
    }

    if (!user.isActive) {
      throw new AppError({
        code: ERROR_CODES.AUTH_ACCOUNT_SUSPENDED,
        message: 'Account has been suspended',
      });
    }

    const now = new Date();
    await this.repos.users.updateLastLogin(user.id, now);
    user.lastLoginAt = now;

    await this.repos.auditLogs.append({
      actorUserId: user.id,
      organizationId: null,
      actorRole: user.globalRole,
      action: 'AUTH_LOGIN',
      resourceType: 'User',
      resourceId: user.id,
      metadata: {},
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return this.issueSessionTokens(user, null, meta);
  }

  public async refresh(
    rawRefreshToken: string | undefined,
    meta: RequestMeta
  ): Promise<AuthResultWithCookie> {
    if (!rawRefreshToken || rawRefreshToken.trim().length < 16) {
      throw new AppError({
        code: ERROR_CODES.AUTH_TOKEN_INVALID,
        message: 'Refresh token is missing or invalid',
      });
    }

    const now = new Date();
    const tokenHash = sha256Hex(rawRefreshToken);
    const nextRawRefreshToken = generateOpaqueToken(32);
    const nextTokenHash = sha256Hex(nextRawRefreshToken);

    const outcome = await this.repos.runInTransaction(async (session) => {
      const claimed = await this.repos.refreshTokens.consumeActiveToken(
        tokenHash,
        nextTokenHash,
        now,
        session
      );

      if (!claimed) {
        const existing = await this.repos.refreshTokens.findByTokenHash(
          tokenHash,
          session
        );
        if (!existing) {
          return { kind: 'INVALID' as const };
        }
        if (existing.revokedAt !== null) {
          // Token-family reuse detected: revoke every token in this compromised family
          await this.repos.refreshTokens.revokeFamily(
            existing.familyId,
            now,
            session
          );
          await this.repos.auditLogs.append(
            {
              actorUserId: existing.userId,
              organizationId: null,
              actorRole: 'USER',
              action: 'AUTH_TOKEN_REUSE',
              resourceType: 'RefreshToken',
              resourceId: existing.familyId,
              metadata: { reason: 'revoked_token_replayed' },
              ipAddress: meta.ipAddress,
              userAgent: meta.userAgent,
              requestId: meta.requestId,
            },
            session
          );
          return { kind: 'REUSE' as const };
        }
        return { kind: 'EXPIRED' as const };
      }

      const user = await this.repos.users.findById(claimed.userId, { session });
      if (!user || !user.isActive) {
        await this.repos.refreshTokens.revokeFamily(
          claimed.familyId,
          now,
          session
        );
        return { kind: 'ACCOUNT_INVALID' as const };
      }

      await this.repos.refreshTokens.create(
        {
          userId: user.id,
          tokenHash: nextTokenHash,
          familyId: claimed.familyId,
          replacedByTokenHash: null,
          expiresAt: this.refreshExpiresAt(now),
          revokedAt: null,
          userAgent: meta.userAgent,
          ipAddress: meta.ipAddress,
        },
        session
      );

      return { kind: 'ROTATED' as const, user };
    });

    if (outcome.kind === 'REUSE') {
      throw new AppError({
        code: ERROR_CODES.AUTH_TOKEN_REUSE_DETECTED,
        message: 'Refresh token reuse detected. Session family has been revoked.',
      });
    }
    if (outcome.kind === 'EXPIRED') {
      throw new AppError({
        code: ERROR_CODES.AUTH_TOKEN_EXPIRED,
        message: 'Refresh token has expired',
      });
    }
    if (outcome.kind === 'ACCOUNT_INVALID') {
      throw new AppError({
        code: ERROR_CODES.AUTH_ACCOUNT_SUSPENDED,
        message: 'Account is inactive or suspended',
      });
    }
    if (outcome.kind !== 'ROTATED') {
      throw new AppError({
        code: ERROR_CODES.AUTH_TOKEN_INVALID,
        message: 'Refresh token is invalid',
      });
    }

    const session = await this.buildSession(outcome.user, null);
    const { token: accessToken, expiresInSeconds } = signAccessToken(
      {
        userId: outcome.user.id,
        globalRole: outcome.user.globalRole,
        activeOrganizationId: session.activeOrganizationId,
      },
      this.env
    );

    return {
      accessToken,
      expiresInSeconds,
      session,
      rawRefreshToken: nextRawRefreshToken,
    };
  }

  public async logout(
    rawRefreshToken: string | undefined,
    actorUserId: string | null,
    meta: RequestMeta
  ): Promise<void> {
    if (!rawRefreshToken) return;
    const now = new Date();
    const tokenHash = sha256Hex(rawRefreshToken);
    const existing = await this.repos.refreshTokens.findByTokenHash(tokenHash);
    if (existing) {
      await this.repos.refreshTokens.revokeFamily(existing.familyId, now);
      await this.repos.auditLogs.append({
        actorUserId: actorUserId ?? existing.userId,
        organizationId: null,
        actorRole: 'USER',
        action: 'AUTH_LOGOUT',
        resourceType: 'RefreshToken',
        resourceId: existing.familyId,
        metadata: {},
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        requestId: meta.requestId,
      });
    }
  }

  public async logoutAll(user: UserRecord, meta: RequestMeta): Promise<number> {
    const now = new Date();
    const revokedCount = await this.repos.refreshTokens.revokeAllForUser(
      user.id,
      now
    );
    await this.repos.auditLogs.append({
      actorUserId: user.id,
      organizationId: null,
      actorRole: user.globalRole,
      action: 'AUTH_LOGOUT_ALL',
      resourceType: 'User',
      resourceId: user.id,
      metadata: { revokedCount },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });
    return revokedCount;
  }

  public async getMe(
    user: UserRecord,
    activeOrganizationId: string | null
  ): Promise<AuthSessionDto> {
    return this.buildSession(user, activeOrganizationId);
  }

  public async switchOrganization(
    user: UserRecord,
    targetOrganizationId: string,
    meta: RequestMeta
  ): Promise<{ accessToken: string; expiresInSeconds: number; session: AuthSessionDto }> {
    const [organization, membership] = await Promise.all([
      this.repos.organizations.findById(targetOrganizationId),
      this.repos.memberships.findByOrgAndUser(targetOrganizationId, user.id),
    ]);

    if (!membership || membership.status !== MEMBERSHIP_STATUSES.ACTIVE) {
      throw new AppError({
        code: ERROR_CODES.TENANT_CROSS_ACCESS_DENIED,
        message: 'You do not have an active membership in the requested organization',
      });
    }

    if (!organization) {
      throw new AppError({
        code: ERROR_CODES.ORGANIZATION_NOT_FOUND,
        message: 'Organization not found',
      });
    }

    if (organization.status === ORGANIZATION_STATUSES.SUSPENDED) {
      throw new AppError({
        code: ERROR_CODES.TENANT_ORG_SUSPENDED,
        message: 'Organization is currently suspended',
      });
    }

    const session = await this.buildSession(user, organization.id);
    const { token: accessToken, expiresInSeconds } = signAccessToken(
      {
        userId: user.id,
        globalRole: user.globalRole,
        activeOrganizationId: organization.id,
      },
      this.env
    );

    await this.repos.auditLogs.append({
      actorUserId: user.id,
      organizationId: organization.id,
      actorRole: membership.role,
      action: 'AUTH_SWITCH_ORG',
      resourceType: 'Organization',
      resourceId: organization.id,
      metadata: {},
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return { accessToken, expiresInSeconds, session };
  }

  public async forgotPassword(
    input: ForgotPasswordInput,
    meta: RequestMeta
  ): Promise<void> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const user = await this.repos.users.findByNormalizedEmail(normalizedEmail);
    if (!user || !user.isActive) {
      return;
    }

    const now = new Date();
    const rawToken = generateOpaqueToken(32);
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = new Date(
      now.getTime() + this.env.PASSWORD_RESET_TTL_MINUTES * 60 * 1000
    );

    await this.repos.runInTransaction(async (session) => {
      await this.repos.passwordResetTokens.invalidateAllForUser(
        user.id,
        now,
        session
      );
      await this.repos.passwordResetTokens.create(
        {
          userId: user.id,
          tokenHash,
          expiresAt,
        },
        session
      );
      await this.repos.auditLogs.append(
        {
          actorUserId: user.id,
          organizationId: null,
          actorRole: user.globalRole,
          action: 'AUTH_PASSWORD_RESET_REQUESTED',
          resourceType: 'User',
          resourceId: user.id,
          metadata: {},
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          requestId: meta.requestId,
        },
        session
      );
    });

    const resetUrl = `${this.env.APP_WEB_URL}/reset-password?token=${encodeURIComponent(rawToken)}`;
    await this.emailService.sendEmail({
      to: user.email,
      subject: 'Reset your DispatchOS password',
      text: `Use this link to reset your DispatchOS password (valid for ${this.env.PASSWORD_RESET_TTL_MINUTES} minutes): ${resetUrl}`,
      html: `<p>Use the link below to reset your DispatchOS password (valid for ${this.env.PASSWORD_RESET_TTL_MINUTES} minutes):</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
    });
  }

  public async resetPassword(
    input: ResetPasswordInput,
    meta: RequestMeta
  ): Promise<void> {
    const now = new Date();
    const tokenHash = sha256Hex(input.token);
    const newPasswordHash = await hashPassword(input.newPassword);

    await this.repos.runInTransaction(async (session) => {
      const consumed = await this.repos.passwordResetTokens.consumeValidToken(
        tokenHash,
        now,
        session
      );
      if (!consumed) {
        throw new AppError({
          code: ERROR_CODES.AUTH_RESET_TOKEN_INVALID,
          message: 'Password reset token is invalid or has expired',
        });
      }

      await this.repos.users.updatePassword(
        consumed.userId,
        newPasswordHash,
        now,
        session
      );
      await this.repos.refreshTokens.revokeAllForUser(
        consumed.userId,
        now,
        session
      );
      await this.repos.passwordResetTokens.invalidateAllForUser(
        consumed.userId,
        now,
        session
      );
      await this.repos.auditLogs.append(
        {
          actorUserId: consumed.userId,
          organizationId: null,
          actorRole: 'USER',
          action: 'AUTH_PASSWORD_RESET',
          resourceType: 'User',
          resourceId: consumed.userId,
          metadata: {},
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          requestId: meta.requestId,
        },
        session
      );
    });
  }
}
