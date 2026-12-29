import {
  ERROR_CODES,
  MEMBERSHIP_STATUSES,
  ORGANIZATION_STATUSES,
  TENANT_ROLES,
  canActorAssignTenantRole,
  type AcceptInvitationInput,
  type CreateOrganizationInput,
  type InviteMemberInput,
  type MembershipDto,
  type MembersFilterQueryInput,
  type OrganizationDto,
  type UpdateMemberRoleInput,
  type UpdateOrganizationInput,
} from '@dispatchos/shared';
import type { EmailService } from '../../core/adapters/email/emailService.js';
import type { AppEnv } from '../../core/config/env.js';
import { toMembershipDto, toOrganizationDto } from '../../core/db/mappers.js';
import type { Phase2Repositories, UserRecord } from '../../core/db/repositories/types.js';
import type { TenantContext } from '../../core/types/express.js';
import { AppError } from '../../core/utils/AppError.js';
import { generateOpaqueToken, sha256Hex } from '../../core/utils/crypto.js';
import { signAccessToken } from '../../core/utils/jwt.js';
import type { RequestMeta } from '../auth/auth.service.js';

export class OrganizationService {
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

  public async createOrganization(
    user: UserRecord,
    input: CreateOrganizationInput,
    meta: RequestMeta
  ): Promise<{
    organization: OrganizationDto;
    accessToken: string;
    expiresInSeconds: number;
  }> {
    const slug = input.slug.trim().toLowerCase();
    const existing = await this.repos.organizations.findBySlug(slug);
    if (existing) {
      throw new AppError({
        code: ERROR_CODES.SLUG_ALREADY_EXISTS,
        message: `Organization slug "${slug}" is already taken`,
      });
    }

    const now = new Date();
    const settings = {
      currency: input.settings?.currency ?? 'INR',
      timezone: input.settings?.timezone ?? 'Asia/Kolkata',
      operatingHours: input.settings?.operatingHours ?? {
        open: '08:00',
        close: '22:00',
      },
      requirePhotoPod: input.settings?.requirePhotoPod ?? false,
      requireOtpPod: input.settings?.requireOtpPod ?? true,
    };

    const org = await this.repos.runInTransaction(async (session) => {
      const createdOrg = await this.repos.organizations.create(
        {
          name: input.name.trim(),
          slug,
          organizationType: input.organizationType,
          status: ORGANIZATION_STATUSES.ACTIVE,
          ownerId: user.id,
          contactEmail: input.contactEmail ?? user.normalizedEmail,
          phoneNumber: input.phoneNumber ?? user.phoneNumber,
          address: input.address ?? null,
          timezone: settings.timezone,
          currency: settings.currency,
          settings,
        },
        session
      );

      await this.repos.memberships.create(
        {
          organizationId: createdOrg.id,
          userId: user.id,
          role: TENANT_ROLES.BUSINESS_OWNER,
          status: MEMBERSHIP_STATUSES.ACTIVE,
          hubIds: [],
          invitedBy: user.id,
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
          actorUserId: user.id,
          organizationId: createdOrg.id,
          actorRole: TENANT_ROLES.BUSINESS_OWNER,
          action: 'ORGANIZATION_CREATED',
          resourceType: 'Organization',
          resourceId: createdOrg.id,
          metadata: { slug: createdOrg.slug },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          requestId: meta.requestId,
        },
        session
      );

      return createdOrg;
    });

    const { token: accessToken, expiresInSeconds } = signAccessToken(
      {
        userId: user.id,
        globalRole: user.globalRole,
        activeOrganizationId: org.id,
      },
      this.env
    );

    return {
      organization: toOrganizationDto(org),
      accessToken,
      expiresInSeconds,
    };
  }

  public getCurrentOrganization(tenant: TenantContext): OrganizationDto {
    return toOrganizationDto(tenant.organization);
  }

  public async updateCurrentOrganization(
    tenant: TenantContext,
    actorUser: UserRecord,
    input: UpdateOrganizationInput,
    meta: RequestMeta
  ): Promise<OrganizationDto> {
    const mergedSettings = input.settings
      ? {
          currency: input.settings.currency ?? tenant.organization.settings.currency,
          timezone: input.settings.timezone ?? tenant.organization.settings.timezone,
          operatingHours:
            input.settings.operatingHours ??
            tenant.organization.settings.operatingHours,
          requirePhotoPod:
            input.settings.requirePhotoPod ??
            tenant.organization.settings.requirePhotoPod,
          requireOtpPod:
            input.settings.requireOtpPod ??
            tenant.organization.settings.requireOtpPod,
        }
      : undefined;

    const patch: Parameters<Phase2Repositories['organizations']['updateById']>[1] = {};
    if (input.name !== undefined) patch.name = input.name.trim();
    if (input.organizationType !== undefined) {
      patch.organizationType = input.organizationType;
    }
    if (input.contactEmail !== undefined) patch.contactEmail = input.contactEmail;
    if (input.phoneNumber !== undefined) patch.phoneNumber = input.phoneNumber;
    if (input.address !== undefined) patch.address = input.address;
    if (mergedSettings) {
      patch.settings = mergedSettings;
      patch.timezone = mergedSettings.timezone;
      patch.currency = mergedSettings.currency;
    }

    const updated = await this.repos.organizations.updateById(
      tenant.organizationId,
      patch
    );
    if (!updated) {
      throw new AppError({
        code: ERROR_CODES.ORGANIZATION_NOT_FOUND,
        message: 'Organization not found',
      });
    }

    await this.repos.auditLogs.append({
      actorUserId: actorUser.id,
      organizationId: tenant.organizationId,
      actorRole: tenant.role,
      action: 'ORGANIZATION_UPDATED',
      resourceType: 'Organization',
      resourceId: tenant.organizationId,
      metadata: { updatedFields: Object.keys(patch) },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return toOrganizationDto(updated);
  }

  public async listMembers(
    tenant: TenantContext,
    query: MembersFilterQueryInput
  ): Promise<{ items: MembershipDto[]; total: number }> {
    const result = await this.repos.memberships.listByOrganization({
      organizationId: tenant.organizationId,
      page: query.page,
      limit: query.limit,
      status: query.status,
      role: query.role,
    });

    const items: MembershipDto[] = [];
    for (const membership of result.items) {
      const user = membership.userId
        ? await this.repos.users.findById(membership.userId)
        : null;
      items.push(toMembershipDto(membership, user));
    }

    return { items, total: result.total };
  }

  public async inviteMember(
    tenant: TenantContext,
    actorUser: UserRecord,
    input: InviteMemberInput,
    meta: RequestMeta
  ): Promise<MembershipDto> {
    if (!canActorAssignTenantRole(tenant.role, input.role)) {
      throw new AppError({
        code: ERROR_CODES.FORBIDDEN_INSUFFICIENT_PERMISSION,
        message: `Role ${tenant.role} is not authorized to invite role ${input.role}`,
      });
    }

    const normalizedEmail = input.email.trim().toLowerCase();

    const existingUser = await this.repos.users.findByNormalizedEmail(normalizedEmail);
    if (existingUser) {
      const existingMembership = await this.repos.memberships.findByOrgAndUser(
        tenant.organizationId,
        existingUser.id
      );
      if (
        existingMembership &&
        existingMembership.status !== MEMBERSHIP_STATUSES.REVOKED
      ) {
        throw new AppError({
          code: ERROR_CODES.DUPLICATE_RESOURCE,
          message: 'This user already belongs to or has a pending invitation in the organization',
        });
      }
    }

    const pendingInvite = await this.repos.memberships.findPendingInviteByEmail(
      tenant.organizationId,
      normalizedEmail
    );
    if (pendingInvite) {
      throw new AppError({
        code: ERROR_CODES.DUPLICATE_RESOURCE,
        message: 'A pending invitation already exists for this email address',
      });
    }

    const now = new Date();
    const rawInviteToken = generateOpaqueToken(32);
    const inviteTokenHash = sha256Hex(rawInviteToken);
    const inviteExpiresAt = new Date(
      now.getTime() + this.env.INVITE_TOKEN_TTL_HOURS * 60 * 60 * 1000
    );

    const membership = await this.repos.memberships.create({
      organizationId: tenant.organizationId,
      userId: null,
      role: input.role,
      status: MEMBERSHIP_STATUSES.INVITED,
      hubIds: input.hubIds,
      invitedBy: actorUser.id,
      inviteEmail: normalizedEmail,
      inviteTokenHash,
      inviteExpiresAt,
      joinedAt: null,
    });

    await this.repos.auditLogs.append({
      actorUserId: actorUser.id,
      organizationId: tenant.organizationId,
      actorRole: tenant.role,
      action: 'MEMBER_INVITED',
      resourceType: 'Membership',
      resourceId: membership.id,
      metadata: {
        role: input.role,
        hubCount: input.hubIds.length,
        inviteEmail: normalizedEmail,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    const inviteUrl = `${this.env.APP_WEB_URL}/invitations/accept?token=${encodeURIComponent(rawInviteToken)}`;
    await this.emailService.sendEmail({
      to: normalizedEmail,
      subject: `You are invited to join ${tenant.organization.name} on DispatchOS`,
      text: `You have been invited as ${input.role}. Sign in with ${normalizedEmail} and accept here: ${inviteUrl}`,
      html: `<p>You have been invited to join <strong>${tenant.organization.name}</strong> as <strong>${input.role}</strong>.</p><p>Sign in with <strong>${normalizedEmail}</strong> and accept here: <a href="${inviteUrl}">${inviteUrl}</a></p>`,
    });

    return toMembershipDto(membership);
  }

  public async acceptInvitation(
    actorUser: UserRecord,
    input: AcceptInvitationInput,
    meta: RequestMeta
  ): Promise<MembershipDto> {
    const now = new Date();
    const tokenHash = sha256Hex(input.token);
    const invite = await this.repos.memberships.findByInviteTokenHash(tokenHash);

    if (!invite || invite.status !== MEMBERSHIP_STATUSES.INVITED) {
      throw new AppError({
        code: ERROR_CODES.AUTH_INVITE_TOKEN_INVALID,
        message: 'Invitation token is invalid or has already been used',
      });
    }

    if (!invite.inviteExpiresAt || invite.inviteExpiresAt <= now) {
      throw new AppError({
        code: ERROR_CODES.AUTH_INVITE_TOKEN_INVALID,
        message: 'Invitation token has expired',
      });
    }

    if (
      !invite.inviteEmail ||
      actorUser.normalizedEmail !== invite.inviteEmail.toLowerCase()
    ) {
      throw new AppError({
        code: ERROR_CODES.FORBIDDEN_INSUFFICIENT_PERMISSION,
        message: 'Invitation email does not match the signed-in account',
      });
    }

    const accepted = await this.repos.memberships.acceptInvitation(
      invite.id,
      invite.organizationId,
      actorUser.id,
      now
    );

    if (!accepted) {
      throw new AppError({
        code: ERROR_CODES.AUTH_INVITE_TOKEN_INVALID,
        message: 'Invitation could not be accepted',
      });
    }

    await this.repos.auditLogs.append({
      actorUserId: actorUser.id,
      organizationId: invite.organizationId,
      actorRole: accepted.role,
      action: 'MEMBER_INVITATION_ACCEPTED',
      resourceType: 'Membership',
      resourceId: accepted.id,
      metadata: { role: accepted.role },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return toMembershipDto(accepted, actorUser);
  }

  public async updateMemberRole(
    tenant: TenantContext,
    actorUser: UserRecord,
    membershipId: string,
    input: UpdateMemberRoleInput,
    meta: RequestMeta
  ): Promise<MembershipDto> {
    // Strictly tenant-scoped lookup: Tenant A can NEVER resolve Tenant B's membershipId
    const target = await this.repos.memberships.findByOrgAndId(
      tenant.organizationId,
      membershipId
    );
    if (!target) {
      throw new AppError({
        code: ERROR_CODES.RESOURCE_NOT_FOUND,
        message: 'Membership not found in this organization',
      });
    }

    if (target.userId === actorUser.id) {
      throw new AppError({
        code: ERROR_CODES.FORBIDDEN_INSUFFICIENT_PERMISSION,
        message: 'You cannot change your own role',
      });
    }

    if (target.role === TENANT_ROLES.BUSINESS_OWNER) {
      throw new AppError({
        code: ERROR_CODES.FORBIDDEN_INSUFFICIENT_PERMISSION,
        message: 'Organization owner role cannot be modified through this endpoint',
      });
    }

    if (
      !canActorAssignTenantRole(tenant.role, input.role) ||
      !canActorAssignTenantRole(tenant.role, target.role)
    ) {
      throw new AppError({
        code: ERROR_CODES.FORBIDDEN_INSUFFICIENT_PERMISSION,
        message: `Role ${tenant.role} is not authorized to change membership from ${target.role} to ${input.role}`,
      });
    }

    const updated = await this.repos.memberships.updateRoleAndHubs(
      tenant.organizationId,
      membershipId,
      input.role,
      input.hubIds
    );
    if (!updated) {
      throw new AppError({
        code: ERROR_CODES.RESOURCE_NOT_FOUND,
        message: 'Membership not found',
      });
    }

    await this.repos.auditLogs.append({
      actorUserId: actorUser.id,
      organizationId: tenant.organizationId,
      actorRole: tenant.role,
      action: 'MEMBER_ROLE_UPDATED',
      resourceType: 'Membership',
      resourceId: updated.id,
      metadata: {
        fromRole: target.role,
        toRole: input.role,
        hubCount: input.hubIds.length,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    const targetUser = updated.userId
      ? await this.repos.users.findById(updated.userId)
      : null;
    return toMembershipDto(updated, targetUser);
  }

  public async revokeMember(
    tenant: TenantContext,
    actorUser: UserRecord,
    membershipId: string,
    meta: RequestMeta
  ): Promise<MembershipDto> {
    const target = await this.repos.memberships.findByOrgAndId(
      tenant.organizationId,
      membershipId
    );
    if (!target) {
      throw new AppError({
        code: ERROR_CODES.RESOURCE_NOT_FOUND,
        message: 'Membership not found in this organization',
      });
    }

    if (target.userId === actorUser.id) {
      throw new AppError({
        code: ERROR_CODES.FORBIDDEN_INSUFFICIENT_PERMISSION,
        message: 'You cannot revoke your own membership',
      });
    }

    if (target.role === TENANT_ROLES.BUSINESS_OWNER) {
      throw new AppError({
        code: ERROR_CODES.FORBIDDEN_INSUFFICIENT_PERMISSION,
        message: 'Organization owner membership cannot be revoked',
      });
    }

    if (!canActorAssignTenantRole(tenant.role, target.role)) {
      throw new AppError({
        code: ERROR_CODES.FORBIDDEN_INSUFFICIENT_PERMISSION,
        message: `Role ${tenant.role} is not authorized to revoke membership with role ${target.role}`,
      });
    }

    if (target.status === MEMBERSHIP_STATUSES.REVOKED) {
      const user = target.userId ? await this.repos.users.findById(target.userId) : null;
      return toMembershipDto(target, user);
    }

    const revoked = await this.repos.memberships.updateStatus(
      tenant.organizationId,
      membershipId,
      MEMBERSHIP_STATUSES.REVOKED
    );
    if (!revoked) {
      throw new AppError({
        code: ERROR_CODES.RESOURCE_NOT_FOUND,
        message: 'Membership not found',
      });
    }

    // If this user also has a driver profile in this org, force them OFFLINE immediately
    if (revoked.userId) {
      const driver = await this.repos.drivers.findByOrgAndUser(
        tenant.organizationId,
        revoked.userId
      );
      if (driver && driver.availabilityStatus !== 'OFFLINE') {
        await this.repos.drivers.updateByOrgAndId(tenant.organizationId, driver.id, {
          availabilityStatus: 'OFFLINE',
        });
      }
    }

    await this.repos.auditLogs.append({
      actorUserId: actorUser.id,
      organizationId: tenant.organizationId,
      actorRole: tenant.role,
      action: 'MEMBER_REVOKED',
      resourceType: 'Membership',
      resourceId: revoked.id,
      metadata: {
        previousStatus: target.status,
        role: target.role,
        inviteEmail: target.inviteEmail,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    const targetUser = revoked.userId
      ? await this.repos.users.findById(revoked.userId)
      : null;
    return toMembershipDto(revoked, targetUser);
  }
}
