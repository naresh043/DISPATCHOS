import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';

export interface DeliveryZoneDocument extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  hubId: Types.ObjectId;
  name: string;
  geometry: {
    type: 'Polygon';
    coordinates: [number, number][][];
  };
  baseFeeMinor: number;
  perKmFeeMinor: number;
  slaMinutes: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const geoPolygonSchema = new Schema(
  {
    type: { type: String, enum: ['Polygon'], required: true, default: 'Polygon' },
    coordinates: {
      type: [[[Number]]],
      required: true,
      validate: {
        validator: (rings: number[][][]) => {
          if (!Array.isArray(rings) || rings.length < 1) return false;
          return rings.every((ring) => {
            if (!Array.isArray(ring) || ring.length < 4) return false;
            const first = ring[0];
            const last = ring[ring.length - 1];
            if (!first || !last || first.length !== 2 || last.length !== 2) return false;
            return first[0] === last[0] && first[1] === last[1];
          });
        },
        message: 'Polygon rings must have >= 4 coordinates and be closed',
      },
    },
  },
  { _id: false }
);

const deliveryZoneSchema = new Schema<DeliveryZoneDocument>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    hubId: {
      type: Schema.Types.ObjectId,
      ref: 'Hub',
      required: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    geometry: { type: geoPolygonSchema, required: true },
    baseFeeMinor: { type: Number, required: true, min: 0, max: 1_000_000 },
    perKmFeeMinor: { type: Number, required: true, min: 0, max: 100_000 },
    slaMinutes: { type: Number, required: true, min: 10, max: 10_080, default: 60 },
    isActive: { type: Boolean, required: true, default: true },
  },
  {
    timestamps: true,
    collection: 'deliveryZones',
  }
);

deliveryZoneSchema.index({ geometry: '2dsphere' });
deliveryZoneSchema.index({ organizationId: 1, hubId: 1, isActive: 1 });

export const DeliveryZoneModel: Model<DeliveryZoneDocument> =
  (mongoose.models['DeliveryZone'] as Model<DeliveryZoneDocument> | undefined) ??
  mongoose.model<DeliveryZoneDocument>('DeliveryZone', deliveryZoneSchema);
