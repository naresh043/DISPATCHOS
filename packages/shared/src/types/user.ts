import type { GlobalRole, Permission, TenantRole } from '../rbac/index.js';
import type { EntityId, GeoPoint, ISODateString } from './common.js';

export const USER_STATUSES = {
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
} as const;

export type UserStatus = (typeof USER_STATUSES)[keyof typeof USER_STATUSES];

export interface SavedAddress {
  id: string;
  label: string;
  address: string;
  location: GeoPoint;
}

export interface UserDto {
  id: EntityId;
  firstName: string;
  lastName: string;
  email: string;
  name: string;
  phone: string;
  avatarUrl: string | null;
  isEmailVerified: boolean;
  isActive: boolean;
  globalRole: GlobalRole;
  status: UserStatus;
  lastLoginAt: ISODateString | null;
  passwordChangedAt: ISODateString | null;
  savedAddresses: SavedAddress[];
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export interface OrganizationSummaryDto {
  id: EntityId;
  name: string;
  slug: string;
  status: 'PENDING' | 'ACTIVE' | 'SUSPENDED';
  role: TenantRole;
  membershipStatus: 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'REVOKED';
  hubIds: EntityId[];
}

export interface CustomerProfileDto {
  userId: EntityId;
  organizationId: EntityId;
  name: string;
  email: string;
  phone: string;
  savedAddresses: SavedAddress[];
}

export interface AuthSessionDto {
  user: UserDto;
  activeOrganizationId: EntityId | null;
  activeOrganization: OrganizationSummaryDto | null;
  tenantRole: TenantRole | null;
  hubIds: EntityId[];
  permissions: Permission[];
  availableOrganizations: OrganizationSummaryDto[];
}

export interface AuthTokenResponseDto {
  accessToken: string;
  expiresInSeconds: number;
  session: AuthSessionDto;
}
