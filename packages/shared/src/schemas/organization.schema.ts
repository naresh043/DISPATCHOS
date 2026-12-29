import { z } from 'zod';
import { TENANT_ROLES } from '../rbac/index.js';
import {
  MEMBERSHIP_STATUSES,
  ORGANIZATION_STATUSES,
  ORGANIZATION_TYPES,
} from '../types/organization.js';
import { objectIdSchema, paginationQuerySchema } from './common.schema.js';

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(64)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'Slug must contain lowercase letters, numbers, and hyphens only'
  );

const timeHHmmSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be in HH:mm 24-hour format');

export const organizationSettingsSchema = z
  .object({
    currency: z.string().trim().toUpperCase().length(3).default('INR'),
    timezone: z.string().trim().min(2).max(64).default('Asia/Kolkata'),
    operatingHours: z
      .object({
        open: timeHHmmSchema,
        close: timeHHmmSchema,
      })
      .strict(),
    requirePhotoPod: z.boolean().default(false),
    requireOtpPod: z.boolean().default(true),
  })
  .strict();

const orgTypeValues = Object.values(ORGANIZATION_TYPES) as [
  (typeof ORGANIZATION_TYPES)[keyof typeof ORGANIZATION_TYPES],
  ...(typeof ORGANIZATION_TYPES)[keyof typeof ORGANIZATION_TYPES][],
];

const orgStatusValues = Object.values(ORGANIZATION_STATUSES) as [
  (typeof ORGANIZATION_STATUSES)[keyof typeof ORGANIZATION_STATUSES],
  ...(typeof ORGANIZATION_STATUSES)[keyof typeof ORGANIZATION_STATUSES][],
];

export const createOrganizationSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    slug: slugSchema,
    organizationType: z.enum(orgTypeValues).default(ORGANIZATION_TYPES.LOGISTICS),
    contactEmail: z.string().trim().toLowerCase().email().max(255).nullable().optional(),
    phoneNumber: z.string().trim().min(7).max(20).nullable().optional(),
    address: z.string().trim().min(3).max(300).nullable().optional(),
    settings: organizationSettingsSchema.optional(),
  })
  .strict();

export const updateOrganizationSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    organizationType: z.enum(orgTypeValues).optional(),
    contactEmail: z.string().trim().toLowerCase().email().max(255).nullable().optional(),
    phoneNumber: z.string().trim().min(7).max(20).nullable().optional(),
    address: z.string().trim().min(3).max(300).nullable().optional(),
    settings: organizationSettingsSchema.partial().optional(),
  })
  .strict();

const invitableRoles = [
  TENANT_ROLES.BUSINESS_ADMIN,
  TENANT_ROLES.HUB_MANAGER,
  TENANT_ROLES.DISPATCHER,
  TENANT_ROLES.DELIVERY_PARTNER,
] as const;

export const inviteMemberSchema = z
  .object({
    email: z.string().trim().toLowerCase().email().max(255),
    name: z.string().trim().min(2).max(100),
    role: z.enum(invitableRoles),
    hubIds: z.array(objectIdSchema).default([]),
  })
  .strict()
  .refine(
    (data) =>
      data.role !== TENANT_ROLES.HUB_MANAGER || data.hubIds.length > 0,
    {
      message: 'HUB_MANAGER invitations must specify at least one hubId',
      path: ['hubIds'],
    }
  );

export const updateMemberRoleSchema = z
  .object({
    role: z.enum(invitableRoles),
    hubIds: z.array(objectIdSchema).default([]),
  })
  .strict()
  .refine(
    (data) =>
      data.role !== TENANT_ROLES.HUB_MANAGER || data.hubIds.length > 0,
    {
      message: 'HUB_MANAGER must have at least one assigned hubId',
      path: ['hubIds'],
    }
  );

export const createApiKeySchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    scopes: z
      .array(z.enum(['deliveries:write', 'deliveries:read']))
      .min(1)
      .default(['deliveries:write', 'deliveries:read']),
    webhookUrl: z.string().trim().url().max(512).nullable().optional(),
  })
  .strict();

export const acceptInvitationSchema = z
  .object({
    token: z.string().trim().min(16).max(256),
  })
  .strict();

export const platformUpdateOrganizationSchema = z
  .object({
    status: z.enum(orgStatusValues),
    reason: z.string().trim().min(3).max(300).optional(),
  })
  .strict();

export const platformOrganizationsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(orgStatusValues).optional(),
  search: z.string().trim().max(120).optional(),
});

export const platformAuditLogsQuerySchema = paginationQuerySchema.extend({
  organizationId: objectIdSchema.optional(),
  actorUserId: objectIdSchema.optional(),
  action: z.string().trim().max(80).optional(),
});

export const membersFilterQuerySchema = paginationQuerySchema.extend({
  status: z
    .enum([
      MEMBERSHIP_STATUSES.INVITED,
      MEMBERSHIP_STATUSES.ACTIVE,
      MEMBERSHIP_STATUSES.SUSPENDED,
      MEMBERSHIP_STATUSES.REVOKED,
    ])
    .optional(),
  role: z
    .enum([
      TENANT_ROLES.BUSINESS_OWNER,
      TENANT_ROLES.BUSINESS_ADMIN,
      TENANT_ROLES.HUB_MANAGER,
      TENANT_ROLES.DISPATCHER,
      TENANT_ROLES.DELIVERY_PARTNER,
      TENANT_ROLES.CUSTOMER,
    ])
    .optional(),
});

export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;
export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>;
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;
export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleSchema>;
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;
export type PlatformUpdateOrganizationInput = z.infer<
  typeof platformUpdateOrganizationSchema
>;
export type PlatformOrganizationsQueryInput = z.infer<
  typeof platformOrganizationsQuerySchema
>;
export type PlatformAuditLogsQueryInput = z.infer<
  typeof platformAuditLogsQuerySchema
>;
export type MembersFilterQueryInput = z.infer<typeof membersFilterQuerySchema>;
export type CreateApiKeyInput = z.infer<typeof createApiKeySchema>;
