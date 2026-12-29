import { z } from 'zod';
import {
  ALL_DELIVERY_STATUSES,
  ALL_PAYMENT_STATUSES,
  DELIVERY_STATUSES,
} from '../state-machines/index.js';
import { PACKAGE_PRIORITIES, PAYMENT_METHODS } from '../types/delivery.js';
import {
  geoPointSchema,
  objectIdSchema,
  paginationQuerySchema,
} from './common.schema.js';

const contactPointSchema = z
  .object({
    address: z.string().trim().min(5).max(300),
    contactName: z.string().trim().min(2).max(100),
    contactPhone: z
      .string()
      .trim()
      .min(7)
      .max(20)
      .regex(/^[+0-9()\-\s]+$/, 'Invalid phone number format'),
    contactEmail: z.string().trim().toLowerCase().email().max(255).nullable().optional(),
    location: geoPointSchema,
  })
  .strict();

const priorityValues = Object.values(PACKAGE_PRIORITIES) as [
  (typeof PACKAGE_PRIORITIES)[keyof typeof PACKAGE_PRIORITIES],
  ...(typeof PACKAGE_PRIORITIES)[keyof typeof PACKAGE_PRIORITIES][],
];

const paymentMethodValues = Object.values(PAYMENT_METHODS) as [
  (typeof PAYMENT_METHODS)[keyof typeof PAYMENT_METHODS],
  ...(typeof PAYMENT_METHODS)[keyof typeof PAYMENT_METHODS][],
];

export const packageSpecSchema = z
  .object({
    description: z.string().trim().min(2).max(240),
    weightKg: z.number().positive().max(1000),
    priority: z.enum(priorityValues).default(PACKAGE_PRIORITIES.STANDARD),
  })
  .strict();

export const createDeliverySchema = z
  .object({
    hubId: objectIdSchema.optional(),
    pickup: contactPointSchema,
    dropoff: contactPointSchema,
    package: packageSpecSchema,
    paymentMethod: z.enum(paymentMethodValues).default(PAYMENT_METHODS.PREPAID),
    externalReferenceId: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

export const customerBookDeliverySchema = z
  .object({
    organizationSlug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .min(2)
      .max(64),
    pickup: contactPointSchema,
    dropoff: contactPointSchema,
    package: packageSpecSchema,
    paymentMethod: z.enum(paymentMethodValues).default(PAYMENT_METHODS.PREPAID),
  })
  .strict();

export const externalIntakeDeliverySchema = z
  .object({
    externalReferenceId: z.string().trim().min(1).max(120),
    hubCode: z.string().trim().toUpperCase().min(2).max(24).optional(),
    pickup: contactPointSchema,
    dropoff: contactPointSchema,
    package: packageSpecSchema,
    paymentMethod: z.enum(paymentMethodValues).default(PAYMENT_METHODS.PREPAID),
  })
  .strict();

export const deliveryQuoteSchema = z
  .object({
    organizationSlug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .min(2)
      .max(64)
      .optional(),
    pickupLocation: geoPointSchema,
    dropoffLocation: geoPointSchema,
    weightKg: z.number().positive().max(1000),
    priority: z.enum(priorityValues).default(PACKAGE_PRIORITIES.STANDARD),
  })
  .strict();

export const updateDeliverySchema = z
  .object({
    pickup: contactPointSchema.partial().optional(),
    dropoff: contactPointSchema.partial().optional(),
    package: packageSpecSchema.partial().optional(),
  })
  .strict();

const deliveryStatusValues = ALL_DELIVERY_STATUSES as [
  (typeof ALL_DELIVERY_STATUSES)[number],
  ...(typeof ALL_DELIVERY_STATUSES)[number][],
];

const paymentStatusValues = ALL_PAYMENT_STATUSES as [
  (typeof ALL_PAYMENT_STATUSES)[number],
  ...(typeof ALL_PAYMENT_STATUSES)[number][],
];

export const updateDeliveryStatusSchema = z
  .object({
    toStatus: z.enum([
      DELIVERY_STATUSES.QUEUED,
      DELIVERY_STATUSES.PICKUP_EN_ROUTE,
      DELIVERY_STATUSES.PICKED_UP,
      DELIVERY_STATUSES.IN_TRANSIT,
      DELIVERY_STATUSES.ARRIVED,
    ]),
    reason: z.string().trim().min(2).max(300).optional(),
  })
  .strict();

export const cancelDeliverySchema = z
  .object({
    reason: z.string().trim().min(3).max(300),
  })
  .strict();

export const rateDeliverySchema = z
  .object({
    score: z.number().int().min(1).max(5),
    comment: z.string().trim().max(500).default(''),
  })
  .strict();

export const deliveryFilterQuerySchema = paginationQuerySchema.extend({
  status: z.enum(deliveryStatusValues).optional(),
  paymentStatus: z.enum(paymentStatusValues).optional(),
  hubId: objectIdSchema.optional(),
  driverId: objectIdSchema.optional(),
  search: z.string().trim().max(120).optional(),
  fromDate: z.string().datetime().optional(),
  toDate: z.string().datetime().optional(),
});

export const bulkCsvRowSchema = z
  .object({
    externalReferenceId: z.string().trim().max(120).optional(),
    pickupAddress: z.string().trim().min(5).max(300),
    pickupContactName: z.string().trim().min(2).max(100),
    pickupContactPhone: z.string().trim().min(7).max(20),
    pickupLat: z.coerce.number().min(-90).max(90),
    pickupLng: z.coerce.number().min(-180).max(180),
    dropoffAddress: z.string().trim().min(5).max(300),
    dropoffContactName: z.string().trim().min(2).max(100),
    dropoffContactPhone: z.string().trim().min(7).max(20),
    dropoffContactEmail: z.string().trim().toLowerCase().email().optional(),
    dropoffLat: z.coerce.number().min(-90).max(90),
    dropoffLng: z.coerce.number().min(-180).max(180),
    packageDescription: z.string().trim().min(2).max(240),
    weightKg: z.coerce.number().positive().max(1000),
    priority: z.enum(priorityValues).default(PACKAGE_PRIORITIES.STANDARD),
    paymentMethod: z.enum(paymentMethodValues).default(PAYMENT_METHODS.PREPAID),
  })
  .strict();

export const publicTrackingSchema = z
  .object({
    trackingToken: z.string().min(16),
    organizationName: z.string().min(1),
    deliveryStatus: z.enum(deliveryStatusValues),
    pickupSummary: z
      .object({
        address: z.string(),
        location: geoPointSchema,
      })
      .strict(),
    dropoffSummary: z
      .object({
        address: z.string(),
        location: geoPointSchema,
      })
      .strict(),
    estimatedMinutes: z.number().nonnegative(),
    slaDeadlineAt: z.string().datetime(),
    deliveredAt: z.string().datetime().nullable(),
    driverSummary: z
      .object({
        firstName: z.string(),
        vehicleType: z.enum(['BIKE', 'SCOOTER', 'CAR', 'VAN']).nullable(),
        maskedPhone: z.string().nullable(),
        currentLocation: geoPointSchema.nullable(),
      })
      .strict()
      .nullable(),
    timeline: z.array(
      z
        .object({
          status: z.enum(deliveryStatusValues),
          timestamp: z.string().datetime(),
        })
        .strict()
    ),
  })
  .strict();

export type CreateDeliveryInput = z.infer<typeof createDeliverySchema>;
export type CustomerBookDeliveryInput = z.infer<typeof customerBookDeliverySchema>;
export type ExternalIntakeDeliveryInput = z.infer<
  typeof externalIntakeDeliverySchema
>;
export type DeliveryQuoteInput = z.infer<typeof deliveryQuoteSchema>;
export type UpdateDeliveryInput = z.infer<typeof updateDeliverySchema>;
export type UpdateDeliveryStatusInput = z.infer<
  typeof updateDeliveryStatusSchema
>;
export type CancelDeliveryInput = z.infer<typeof cancelDeliverySchema>;
export type RateDeliveryInput = z.infer<typeof rateDeliverySchema>;
export type DeliveryFilterQueryInput = z.infer<typeof deliveryFilterQuerySchema>;
export type BulkCsvRowInput = z.infer<typeof bulkCsvRowSchema>;
