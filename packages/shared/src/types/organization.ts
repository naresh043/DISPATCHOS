import type { TenantRole } from '../rbac/index.js';
import type { EntityId, ISODateString } from './common.js';

export const ORGANIZATION_STATUSES = {
  PENDING: 'PENDING',
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
} as const;

export type OrganizationStatus =
  (typeof ORGANIZATION_STATUSES)[keyof typeof ORGANIZATION_STATUSES];

export const ORGANIZATION_TYPES = {
  LOGISTICS: 'LOGISTICS',
  COMMERCE: 'COMMERCE',
  PHARMACY: 'PHARMACY',
  FOOD_DELIVERY: 'FOOD_DELIVERY',
  COURIER: 'COURIER',
  OTHER: 'OTHER',
} as const;

export type OrganizationType =
  (typeof ORGANIZATION_TYPES)[keyof typeof ORGANIZATION_TYPES];

export const MEMBERSHIP_STATUSES = {
  INVITED: 'INVITED',
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
  REVOKED: 'REVOKED',
} as const;

export type MembershipStatus =
  (typeof MEMBERSHIP_STATUSES)[keyof typeof MEMBERSHIP_STATUSES];

export interface OperatingHours {
  open: string;
  close: string;
}

export interface OrganizationSettings {
  currency: string;
  timezone: string;
  operatingHours: OperatingHours;
  requirePhotoPod: boolean;
  requireOtpPod: boolean;
}

export interface OrganizationDto {
  id: EntityId;
  name: string;
  slug: string;
  organizationType: OrganizationType;
  ownerId: EntityId;
  contactEmail: string | null;
  phoneNumber: string | null;
  address: string | null;
  status: OrganizationStatus;
  settings: OrganizationSettings;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export interface MembershipDto {
  id: EntityId;
  organizationId: EntityId;
  userId: EntityId | null;
  role: TenantRole;
  hubIds: EntityId[];
  status: MembershipStatus;
  inviteEmail?: string | null;
  invitedBy: EntityId | null;
  joinedAt: ISODateString | null;
  user?: {
    id: EntityId;
    name: string;
    email: string;
    phone: string;
  };
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export interface ApiKeyDto {
  id: EntityId;
  organizationId: EntityId;
  name: string;
  keyPrefix: string;
  scopes: string[];
  webhookUrl: string | null;
  lastUsedAt: ISODateString | null;
  revokedAt: ISODateString | null;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export interface CreatedApiKeyDto extends ApiKeyDto {
  /** Shown once upon creation; never stored or returned again in plaintext */
  plaintextKey: string;
  plaintextWebhookSecret: string | null;
}
