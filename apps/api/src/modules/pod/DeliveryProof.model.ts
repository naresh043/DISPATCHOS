import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import {
  FAILURE_REASON_CODES,
  type FailureReasonCode,
} from '@dispatchos/shared';

export interface DeliveryProofDocument extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  deliveryId: Types.ObjectId;
  driverId: Types.ObjectId;
  otpHash: string;
  otpSalt: string;
  otpCiphertext: string | null;
  otpExpiresAt: Date;
  otpAttempts: number;
  otpVerifiedAt: Date | null;
  isOverridden: boolean;
  overrideByUserId: Types.ObjectId | null;
  overrideReason: string | null;
  photoUrl: string | null;
  photoKey: string | null;
  photoMimeType: string | null;
  signatureUrl: string | null;
  signatureKey: string | null;
  signatureMimeType: string | null;
  verifiedLocation: {
    type: 'Point';
    coordinates: [number, number];
  } | null;
  dropoffDistanceMeters: number | null;
  failureReason: FailureReasonCode | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const geoPointSchema = new Schema(
  {
    type: { type: String, enum: ['Point'], required: true, default: 'Point' },
    coordinates: { type: [Number], required: true },
  },
  { _id: false }
);

const deliveryProofSchema = new Schema<DeliveryProofDocument>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    deliveryId: {
      type: Schema.Types.ObjectId,
      ref: 'Delivery',
      required: true,
    },
    driverId: {
      type: Schema.Types.ObjectId,
      ref: 'Driver',
      required: true,
    },
    otpHash: { type: String, required: true, select: false },
    otpSalt: { type: String, required: true, select: false },
    otpCiphertext: { type: String, default: null, select: false },
    otpExpiresAt: { type: Date, required: true },
    otpAttempts: { type: Number, required: true, min: 0, max: 10, default: 0 },
    otpVerifiedAt: { type: Date, default: null },
    isOverridden: { type: Boolean, required: true, default: false },
    overrideByUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    overrideReason: { type: String, default: null, maxlength: 300 },
    photoUrl: { type: String, default: null },
    photoKey: { type: String, default: null, select: false },
    photoMimeType: { type: String, default: null },
    signatureUrl: { type: String, default: null },
    signatureKey: { type: String, default: null, select: false },
    signatureMimeType: { type: String, default: null },
    verifiedLocation: { type: geoPointSchema, default: null },
    dropoffDistanceMeters: { type: Number, default: null, min: 0 },
    failureReason: {
      type: String,
      enum: [...Object.values(FAILURE_REASON_CODES), null],
      default: null,
    },
    notes: { type: String, default: null, maxlength: 500 },
  },
  {
    timestamps: true,
    collection: 'deliveryProofs',
  }
);

deliveryProofSchema.index({ deliveryId: 1 }, { unique: true });
deliveryProofSchema.index({ organizationId: 1, driverId: 1, createdAt: -1 });

export const DeliveryProofModel: Model<DeliveryProofDocument> =
  (mongoose.models['DeliveryProof'] as
    | Model<DeliveryProofDocument>
    | undefined) ??
  mongoose.model<DeliveryProofDocument>('DeliveryProof', deliveryProofSchema);
