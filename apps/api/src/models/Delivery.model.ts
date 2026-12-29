import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import {
  ALL_DELIVERY_STATUSES,
  ALL_PAYMENT_STATUSES,
  DELIVERY_STATUSES,
  INTAKE_CHANNELS,
  PACKAGE_PRIORITIES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  type DeliveryStatus,
  type IntakeChannel,
  type PackagePriority,
  type PaymentMethod,
  type PaymentStatus,
} from '@dispatchos/shared';

export interface DeliveryContactSubdoc {
  address: string;
  contactName: string;
  contactPhone: string;
  contactEmail?: string | null;
  location: {
    type: 'Point';
    coordinates: [number, number];
  };
}

export interface StatusHistorySubdoc {
  from: DeliveryStatus | null;
  to: DeliveryStatus;
  actorId: Types.ObjectId | null;
  actorRole: string;
  reason?: string | null;
  timestamp: Date;
}

export interface DeliveryDocument extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  hubId: Types.ObjectId;
  zoneId: Types.ObjectId | null;
  customerId: Types.ObjectId | null;
  intakeChannel: IntakeChannel;
  trackingToken: string;
  externalReferenceId: string | null;
  pickup: DeliveryContactSubdoc;
  dropoff: DeliveryContactSubdoc;
  package: {
    description: string;
    weightKg: number;
    priority: PackagePriority;
  };
  pricing: {
    baseMinor: number;
    distanceMinor: number;
    totalMinor: number;
    currency: string;
    distanceKm: number;
    estimatedMinutes: number;
  };
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  deliveryStatus: DeliveryStatus;
  assignedDriverId: Types.ObjectId | null;
  slaDeadlineAt: Date;
  deliveredAt: Date | null;
  statusHistory: StatusHistorySubdoc[];
  rating: {
    score: number;
    comment: string;
    ratedAt: Date;
  } | null;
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

const contactPointSchema = new Schema<DeliveryContactSubdoc>(
  {
    address: { type: String, required: true, trim: true, maxlength: 300 },
    contactName: { type: String, required: true, trim: true, maxlength: 100 },
    contactPhone: { type: String, required: true, trim: true, maxlength: 20 },
    contactEmail: { type: String, trim: true, lowercase: true, default: null },
    location: { type: geoPointSchema, required: true },
  },
  { _id: false }
);

const statusHistorySchema = new Schema<StatusHistorySubdoc>(
  {
    from: { type: String, enum: [...ALL_DELIVERY_STATUSES, null], default: null },
    to: { type: String, enum: ALL_DELIVERY_STATUSES, required: true },
    actorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    actorRole: { type: String, required: true },
    reason: { type: String, default: null, maxlength: 300 },
    timestamp: { type: Date, required: true, default: Date.now },
  },
  { _id: false }
);

const deliverySchema = new Schema<DeliveryDocument>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    hubId: { type: Schema.Types.ObjectId, ref: 'Hub', required: true },
    zoneId: { type: Schema.Types.ObjectId, ref: 'DeliveryZone', default: null },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    intakeChannel: {
      type: String,
      enum: Object.values(INTAKE_CHANNELS),
      required: true,
      default: INTAKE_CHANNELS.DASHBOARD,
    },
    trackingToken: { type: String, required: true },
    externalReferenceId: { type: String, trim: true, default: null },
    pickup: { type: contactPointSchema, required: true },
    dropoff: { type: contactPointSchema, required: true },
    package: {
      description: { type: String, required: true, trim: true, maxlength: 240 },
      weightKg: { type: Number, required: true, min: 0.01, max: 1000 },
      priority: {
        type: String,
        enum: Object.values(PACKAGE_PRIORITIES),
        required: true,
        default: PACKAGE_PRIORITIES.STANDARD,
      },
    },
    pricing: {
      baseMinor: { type: Number, required: true, min: 0 },
      distanceMinor: { type: Number, required: true, min: 0 },
      totalMinor: { type: Number, required: true, min: 0 },
      currency: { type: String, required: true, uppercase: true, maxlength: 3 },
      distanceKm: { type: Number, required: true, min: 0 },
      estimatedMinutes: { type: Number, required: true, min: 0 },
    },
    paymentMethod: {
      type: String,
      enum: Object.values(PAYMENT_METHODS),
      required: true,
      default: PAYMENT_METHODS.PREPAID,
    },
    paymentStatus: {
      type: String,
      enum: ALL_PAYMENT_STATUSES,
      required: true,
      default: PAYMENT_STATUSES.PENDING,
    },
    deliveryStatus: {
      type: String,
      enum: ALL_DELIVERY_STATUSES,
      required: true,
      default: DELIVERY_STATUSES.QUEUED,
    },
    assignedDriverId: { type: Schema.Types.ObjectId, ref: 'Driver', default: null },
    slaDeadlineAt: { type: Date, required: true },
    deliveredAt: { type: Date, default: null },
    statusHistory: { type: [statusHistorySchema], default: [] },
    rating: {
      type: new Schema(
        {
          score: { type: Number, required: true, min: 1, max: 5 },
          comment: { type: String, default: '', maxlength: 500 },
          ratedAt: { type: Date, required: true },
        },
        { _id: false }
      ),
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'deliveries',
  }
);

deliverySchema.index({ trackingToken: 1 }, { unique: true });
deliverySchema.index(
  { organizationId: 1, externalReferenceId: 1 },
  {
    unique: true,
    partialFilterExpression: { externalReferenceId: { $type: 'string' } },
  }
);
deliverySchema.index({ organizationId: 1, deliveryStatus: 1, createdAt: -1 });
deliverySchema.index({ organizationId: 1, hubId: 1, deliveryStatus: 1, createdAt: -1 });
deliverySchema.index({ organizationId: 1, assignedDriverId: 1, deliveryStatus: 1 });
deliverySchema.index({ organizationId: 1, customerId: 1, createdAt: -1 });
deliverySchema.index({ customerId: 1, createdAt: -1 });
deliverySchema.index({ organizationId: 1, createdAt: -1 });

export const DeliveryModel: Model<DeliveryDocument> =
  (mongoose.models['Delivery'] as Model<DeliveryDocument> | undefined) ??
  mongoose.model<DeliveryDocument>('Delivery', deliverySchema);
