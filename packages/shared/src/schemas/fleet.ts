import { z } from 'zod';
import {
  DRIVER_AVAILABILITY_STATUSES,
  VEHICLE_STATUSES,
  VEHICLE_TYPES,
} from '../types/fleet.js';
import { geoPointSchema, geoPolygonSchema, objectIdSchema } from './common.js';

export const createHubSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{2,24}$/, 'Hub code must be 2-24 uppercase alphanumeric characters'),
    address: z.string().trim().min(5).max(300),
    location: geoPointSchema,
    serviceRadiusKm: z.number().positive().max(250).default(15),
    isActive: z.boolean().default(true),
  })
  .strict();

export const updateHubSchema = createHubSchema.partial().strict();

export const createZoneSchema = z
  .object({
    hubId: objectIdSchema,
    name: z.string().trim().min(2).max(120),
    geometry: geoPolygonSchema,
    baseFeeMinor: z.number().int().min(0).max(1_000_000),
    perKmFeeMinor: z.number().int().min(0).max(100_000),
    slaMinutes: z.number().int().min(10).max(10_080).default(60),
    isActive: z.boolean().default(true),
  })
  .strict();

export const updateZoneSchema = createZoneSchema.partial().strict();

const vehicleTypes = Object.values(VEHICLE_TYPES) as [
  (typeof VEHICLE_TYPES)[keyof typeof VEHICLE_TYPES],
  ...(typeof VEHICLE_TYPES)[keyof typeof VEHICLE_TYPES][],
];

const vehicleStatuses = Object.values(VEHICLE_STATUSES) as [
  (typeof VEHICLE_STATUSES)[keyof typeof VEHICLE_STATUSES],
  ...(typeof VEHICLE_STATUSES)[keyof typeof VEHICLE_STATUSES][],
];

export const createVehicleSchema = z
  .object({
    plateNumber: z.string().trim().toUpperCase().min(3).max(24),
    type: z.enum(vehicleTypes),
    maxWeightKg: z.number().positive().max(10_000),
    maxVolumeLiters: z.number().positive().max(50_000),
    status: z.enum(vehicleStatuses).default(VEHICLE_STATUSES.ACTIVE),
  })
  .strict();

export const updateVehicleSchema = createVehicleSchema.partial().strict();

export const createDriverSchema = z
  .object({
    userId: objectIdSchema,
    hubId: objectIdSchema,
    vehicleId: objectIdSchema.nullable().default(null),
    isVerified: z.boolean().default(false),
    maxConcurrentDeliveries: z.number().int().min(1).max(10).default(2),
  })
  .strict();

export const updateDriverSchema = z
  .object({
    hubId: objectIdSchema.optional(),
    vehicleId: objectIdSchema.nullable().optional(),
    isVerified: z.boolean().optional(),
    maxConcurrentDeliveries: z.number().int().min(1).max(10).optional(),
  })
  .strict();

const availabilityValues = Object.values(DRIVER_AVAILABILITY_STATUSES) as [
  (typeof DRIVER_AVAILABILITY_STATUSES)[keyof typeof DRIVER_AVAILABILITY_STATUSES],
  ...(typeof DRIVER_AVAILABILITY_STATUSES)[keyof typeof DRIVER_AVAILABILITY_STATUSES][],
];

export const updateDriverAvailabilitySchema = z
  .object({
    availabilityStatus: z.enum(availabilityValues),
  })
  .strict();

export type CreateHubInput = z.infer<typeof createHubSchema>;
export type UpdateHubInput = z.infer<typeof updateHubSchema>;
export type CreateZoneInput = z.infer<typeof createZoneSchema>;
export type UpdateZoneInput = z.infer<typeof updateZoneSchema>;
export type CreateVehicleInput = z.infer<typeof createVehicleSchema>;
export type UpdateVehicleInput = z.infer<typeof updateVehicleSchema>;
export type CreateDriverInput = z.infer<typeof createDriverSchema>;
export type UpdateDriverInput = z.infer<typeof updateDriverSchema>;
export type UpdateDriverAvailabilityInput = z.infer<
  typeof updateDriverAvailabilitySchema
>;
