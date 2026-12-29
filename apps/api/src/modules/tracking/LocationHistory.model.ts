import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';

export interface LocationHistoryDocument extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  driverId: Types.ObjectId;
  deliveryId: Types.ObjectId | null;
  location: {
    type: 'Point';
    coordinates: [number, number];
  };
  heading: number;
  speedKmh: number;
  recordedAt: Date;
  expiresAt: Date;
  createdAt: Date;
}

const geoPointSchema = new Schema(
  {
    type: { type: String, enum: ['Point'], required: true, default: 'Point' },
    coordinates: {
      type: [Number],
      required: true,
    },
  },
  { _id: false }
);

const locationHistorySchema = new Schema<LocationHistoryDocument>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    driverId: {
      type: Schema.Types.ObjectId,
      ref: 'Driver',
      required: true,
    },
    deliveryId: {
      type: Schema.Types.ObjectId,
      ref: 'Delivery',
      default: null,
    },
    location: {
      type: geoPointSchema,
      required: true,
    },
    heading: { type: Number, required: true, min: 0, max: 360, default: 0 },
    speedKmh: { type: Number, required: true, min: 0, max: 300, default: 0 },
    recordedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'locationHistory',
  }
);

locationHistorySchema.index({ deliveryId: 1, recordedAt: 1 });
locationHistorySchema.index({ organizationId: 1, driverId: 1, recordedAt: -1 });
locationHistorySchema.index({ location: '2dsphere' });
// 7-day automatic TTL cleanup to keep MongoDB Atlas M0 free tier well within 512MB
locationHistorySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const LocationHistoryModel: Model<LocationHistoryDocument> =
  (mongoose.models['LocationHistory'] as
    | Model<LocationHistoryDocument>
    | undefined) ??
  mongoose.model<LocationHistoryDocument>(
    'LocationHistory',
    locationHistorySchema
  );
