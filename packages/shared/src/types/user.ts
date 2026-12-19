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
  email: string;
  name: string;
  phone: string;
  isEmailVerified: boolean;
  globalRole: GlobalRole;
  status: UserStatus;
  savedAddresses: SavedAddress[];
  createdAt: ISODateString;
  updatedAt: ISODateString;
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
  tenantRole: TenantRole | null;
  hubIds: EntityId[];
  permissions: Permission[];
}

export interface AuthTokenResponseDto {
  accessToken: string;
  expiresInSeconds: number;
  session: AuthSessionDto;
}
