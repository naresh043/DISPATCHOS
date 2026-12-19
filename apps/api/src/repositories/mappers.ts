import type {
  AuditLogDto,
  MembershipDto,
  OrganizationDto,
  OrganizationSummaryDto,
  UserDto,
} from '@dispatchos/shared';
import type {
  AuditLogRecord,
  MembershipRecord,
  OrganizationRecord,
  UserRecord,
} from './types.js';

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
