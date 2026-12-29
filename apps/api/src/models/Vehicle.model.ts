import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import {
  VEHICLE_STATUSES,
  VEHICLE_TYPES,
  type VehicleStatus,
  type VehicleType,
} from '@dispatchos/shared';

export interface VehicleDocument extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  plateNumber: string;
  type: VehicleType;
  maxWeightKg: number;
  maxVolumeLiters: number;
  status: VehicleStatus;
  createdAt: Date;
  updatedAt: Date;
}

const vehicleSchema = new Schema<VehicleDocument>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    plateNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 24,
    },
    type: {
      type: String,
      enum: Object.values(VEHICLE_TYPES),
      required: true,
    },
    maxWeightKg: { type: Number, required: true, min: 0.1, max: 10_000 },
    maxVolumeLiters: { type: Number, required: true, min: 0.1, max: 50_000 },
    status: {
      type: String,
      enum: Object.values(VEHICLE_STATUSES),
      required: true,
      default: VEHICLE_STATUSES.ACTIVE,
    },
  },
  {
    timestamps: true,
    collection: 'vehicles',
  }
);

vehicleSchema.index({ organizationId: 1, plateNumber: 1 }, { unique: true });
vehicleSchema.index({ organizationId: 1, status: 1 });

export const VehicleModel: Model<VehicleDocument> =
  (mongoose.models['Vehicle'] as Model<VehicleDocument> | undefined) ??
  mongoose.model<VehicleDocument>('Vehicle', vehicleSchema);
