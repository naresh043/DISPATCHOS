import { z } from 'zod';
import { TENANT_ROLES } from '../rbac/index.js';
import { objectIdSchema } from './common.js';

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

export const createOrganizationSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    slug: slugSchema,
    settings: organizationSettingsSchema.optional(),
  })
  .strict();

export const updateOrganizationSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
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

export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;
export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>;
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;
export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleSchema>;
export type CreateApiKeyInput = z.infer<typeof createApiKeySchema>;
