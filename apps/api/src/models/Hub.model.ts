import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';

export interface HubDocument extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  name: string;
  code: string;
  address: string;
  location: {
    type: 'Point';
    coordinates: [number, number];
  };
  serviceRadiusKm: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const geoPointSchema = new Schema(
  {
    type: { type: String, enum: ['Point'], required: true, default: 'Point' },
    coordinates: {
      type: [Number],
      required: true,
      validate: {
        validator: (coords: number[]) =>
          Array.isArray(coords) &&
          coords.length === 2 &&
          typeof coords[0] === 'number' &&
          typeof coords[1] === 'number' &&
          coords[0] >= -180 &&
          coords[0] <= 180 &&
          coords[1] >= -90 &&
          coords[1] <= 90,
        message: 'Location must be [longitude, latitude] within valid WGS84 bounds',
      },
    },
  },
  { _id: false }
);

const hubSchema = new Schema<HubDocument>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 24,
    },
    address: { type: String, required: true, trim: true, maxlength: 300 },
    location: { type: geoPointSchema, required: true },
    serviceRadiusKm: { type: Number, required: true, min: 0.1, max: 250, default: 15 },
    isActive: { type: Boolean, required: true, default: true },
  },
  {
    timestamps: true,
    collection: 'hubs',
  }
);

hubSchema.index({ organizationId: 1, code: 1 }, { unique: true });
hubSchema.index({ location: '2dsphere' });
hubSchema.index({ organizationId: 1, isActive: 1 });

export const HubModel: Model<HubDocument> =
  (mongoose.models['Hub'] as Model<HubDocument> | undefined) ??
  mongoose.model<HubDocument>('Hub', hubSchema);
