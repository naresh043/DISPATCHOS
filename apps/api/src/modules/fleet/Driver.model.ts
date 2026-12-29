import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import {
  DRIVER_AVAILABILITY_STATUSES,
  type DriverAvailabilityStatus,
} from '@dispatchos/shared';

export interface DriverDocument extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  userId: Types.ObjectId;
  hubId: Types.ObjectId;
  vehicleId: Types.ObjectId | null;
  isVerified: boolean;
  availabilityStatus: DriverAvailabilityStatus;
  currentLocation: {
    type: 'Point';
    coordinates: [number, number];
  };
  lastLocationAt: Date | null;
  activeDeliveryCount: number;
  pendingOfferCount: number;
  maxConcurrentDeliveries: number;
  reliabilityScore: number;
  totalDeliveries: number;
  createdAt: Date;
  updatedAt: Date;
}

const geoPointSchema = new Schema(
  {
    type: { type: String, enum: ['Point'], required: true, default: 'Point' },
    coordinates: {
      type: [Number],
      required: true,
      default: [0, 0],
    },
  },
  { _id: false }
);

const driverSchema = new Schema<DriverDocument>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    hubId: {
      type: Schema.Types.ObjectId,
      ref: 'Hub',
      required: true,
    },
    vehicleId: {
      type: Schema.Types.ObjectId,
      ref: 'Vehicle',
      default: null,
    },
    isVerified: { type: Boolean, required: true, default: false },
    availabilityStatus: {
      type: String,
      enum: Object.values(DRIVER_AVAILABILITY_STATUSES),
      required: true,
      default: DRIVER_AVAILABILITY_STATUSES.OFFLINE,
    },
    currentLocation: {
      type: geoPointSchema,
      required: true,
      default: { type: 'Point', coordinates: [0, 0] },
    },
    lastLocationAt: { type: Date, default: null },
    activeDeliveryCount: { type: Number, required: true, min: 0, default: 0 },
    pendingOfferCount: { type: Number, required: true, min: 0, default: 0 },
    maxConcurrentDeliveries: { type: Number, required: true, min: 1, max: 10, default: 2 },
    reliabilityScore: { type: Number, required: true, min: 0, max: 1, default: 1.0 },
    totalDeliveries: { type: Number, required: true, min: 0, default: 0 },
  },
  {
    timestamps: true,
    collection: 'drivers',
  }
);

driverSchema.index({ organizationId: 1, userId: 1 }, { unique: true });
driverSchema.index({ currentLocation: '2dsphere' });
driverSchema.index({
  organizationId: 1,
  availabilityStatus: 1,
  isVerified: 1,
  hubId: 1,
});

export const DriverModel: Model<DriverDocument> =
  (mongoose.models['Driver'] as Model<DriverDocument> | undefined) ??
  mongoose.model<DriverDocument>('Driver', driverSchema);
