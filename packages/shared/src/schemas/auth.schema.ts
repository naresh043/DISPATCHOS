import { z } from 'zod';
import { objectIdSchema } from './common.schema.js';

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must not exceed 128 characters');

const phoneSchema = z
  .string()
  .trim()
  .min(7, 'Phone number is too short')
  .max(20, 'Phone number is too long')
  .regex(/^[+0-9()\-\s]+$/, 'Invalid phone number format');

export const registerSchema = z
  .object({
    firstName: z.string().trim().min(1).max(60).optional(),
    lastName: z.string().trim().max(60).optional(),
    name: z.string().trim().min(2).max(100).optional(),
    email: z.string().trim().toLowerCase().email().max(255),
    phone: phoneSchema,
    password: passwordSchema,
    accountType: z
      .enum(['BUSINESS_OWNER', 'CUSTOMER', 'DELIVERY_PARTNER'])
      .default('CUSTOMER'),
    organizationName: z.string().trim().min(2).max(120).optional(),
    organizationSlug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        'Slug must contain lowercase letters, numbers, and hyphens only'
      )
      .min(2)
      .max(64)
      .optional(),
  })
  .strict()
  .refine((data) => Boolean(data.firstName || data.name), {
    message: 'firstName or name is required',
    path: ['firstName'],
  })
  .refine(
    (data) =>
      data.accountType !== 'BUSINESS_OWNER' || Boolean(data.organizationName),
    {
      message: 'organizationName is required when registering as BUSINESS_OWNER',
      path: ['organizationName'],
    }
  );

export const loginSchema = z
  .object({
    email: z.string().trim().toLowerCase().email().max(255),
    password: z.string().min(1, 'Password is required').max(128),
  })
  .strict();

export const forgotPasswordSchema = z
  .object({
    email: z.string().trim().toLowerCase().email().max(255),
  })
  .strict();

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(16).max(256),
    newPassword: passwordSchema,
  })
  .strict();

export const switchOrgSchema = z
  .object({
    organizationId: objectIdSchema,
  })
  .strict();

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type SwitchOrgInput = z.infer<typeof switchOrgSchema>;
