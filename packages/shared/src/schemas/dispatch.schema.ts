import { z } from 'zod';
import { FAILURE_REASON_CODES } from '../types/delivery.js';
import { geoPointSchema, objectIdSchema } from './common.schema.js';

export const manualAssignSchema = z
  .object({
    deliveryId: objectIdSchema,
    driverId: objectIdSchema,
    reason: z.string().trim().min(3).max(300).optional(),
  })
  .strict();

export const autoAssignSchema = z
  .object({
    deliveryId: objectIdSchema,
  })
  .strict();

export const acceptOfferSchema = z
  .object({
    notes: z.string().trim().max(240).optional(),
  })
  .strict();

export const rejectOfferSchema = z
  .object({
    rejectionReason: z.string().trim().min(3).max(300),
  })
  .strict();

export const locationPingSchema = z
  .object({
    deliveryId: objectIdSchema.nullable().optional(),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    heading: z.number().min(0).max(360).default(0),
    speedKmh: z.number().min(0).max(300).default(0),
    timestamp: z.string().datetime(),
  })
  .strict();

export const verifyOtpSchema = z
  .object({
    otp: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'OTP must be a 6-digit numeric code'),
  })
  .strict();

export const completeDeliverySchema = z
  .object({
    otp: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'OTP must be a 6-digit numeric code')
      .optional(),
    overrideReason: z.string().trim().min(5).max(300).optional(),
    location: geoPointSchema,
    notes: z.string().trim().max(500).optional(),
  })
  .strict();

const failureReasonValues = Object.values(FAILURE_REASON_CODES) as [
  (typeof FAILURE_REASON_CODES)[keyof typeof FAILURE_REASON_CODES],
  ...(typeof FAILURE_REASON_CODES)[keyof typeof FAILURE_REASON_CODES][],
];

export const failDeliverySchema = z
  .object({
    failureReason: z.enum(failureReasonValues),
    notes: z.string().trim().min(3).max(500).optional(),
    location: geoPointSchema.optional(),
  })
  .strict();

export const uploadProofSchema = z
  .object({
    photoBase64: z.string().min(20).max(7_500_000).optional(),
    signatureBase64: z.string().min(20).max(2_000_000).optional(),
    location: geoPointSchema.optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .strict()
  .refine(
    (data) => Boolean(data.photoBase64 || data.signatureBase64),
    'At least one proof artifact (photo or signature) is required'
  );

export const settlePaymentSchema = z
  .object({
    paymentStatus: z.enum(['PAID', 'FAILED', 'REFUNDED']),
    reference: z.string().trim().max(120).optional(),
    notes: z.string().trim().max(300).optional(),
  })
  .strict();

export type ManualAssignInput = z.infer<typeof manualAssignSchema>;
export type AutoAssignInput = z.infer<typeof autoAssignSchema>;
export type AcceptOfferInput = z.infer<typeof acceptOfferSchema>;
export type RejectOfferInput = z.infer<typeof rejectOfferSchema>;
export type LocationPingInput = z.infer<typeof locationPingSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
export type CompleteDeliveryInput = z.infer<typeof completeDeliverySchema>;
export type FailDeliveryInput = z.infer<typeof failDeliverySchema>;
export type UploadProofInput = z.infer<typeof uploadProofSchema>;
export type SettlePaymentInput = z.infer<typeof settlePaymentSchema>;
