import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import {
  ORGANIZATION_STATUSES,
  ORGANIZATION_TYPES,
  type OrganizationSettings,
  type OrganizationStatus,
  type OrganizationType,
} from '@dispatchos/shared';

export interface OrganizationDocument extends Document {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  organizationType: OrganizationType;
  status: OrganizationStatus;
  ownerId: Types.ObjectId;
  contactEmail: string | null;
  phoneNumber: string | null;
  address: string | null;
  timezone: string;
  currency: string;
  settings: OrganizationSettings;
  createdAt: Date;
  updatedAt: Date;
}

const organizationSchema = new Schema<OrganizationDocument>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    slug: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      maxlength: 64,
    },
    organizationType: {
      type: String,
      enum: Object.values(ORGANIZATION_TYPES),
      required: true,
      default: ORGANIZATION_TYPES.LOGISTICS,
    },
    status: {
      type: String,
      enum: Object.values(ORGANIZATION_STATUSES),
      required: true,
      default: ORGANIZATION_STATUSES.ACTIVE,
    },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    contactEmail: { type: String, default: null, lowercase: true, trim: true },
    phoneNumber: { type: String, default: null, trim: true, maxlength: 20 },
    address: { type: String, default: null, trim: true, maxlength: 300 },
    timezone: { type: String, required: true, default: 'Asia/Kolkata', trim: true },
    currency: { type: String, required: true, default: 'INR', uppercase: true, trim: true },
    settings: {
      currency: { type: String, required: true, default: 'INR', uppercase: true },
      timezone: { type: String, required: true, default: 'Asia/Kolkata' },
      operatingHours: {
        open: { type: String, required: true, default: '08:00' },
        close: { type: String, required: true, default: '22:00' },
      },
      requirePhotoPod: { type: Boolean, required: true, default: false },
      requireOtpPod: { type: Boolean, required: true, default: true },
    },
  },
  {
    timestamps: true,
    collection: 'organizations',
  }
);

// Authoritative Data Ownership: subscriptions owns planId; no currentPlanId on organizations
organizationSchema.index({ slug: 1 }, { unique: true });
organizationSchema.index({ status: 1, createdAt: -1 });
organizationSchema.index({ ownerId: 1 });

export const OrganizationModel: Model<OrganizationDocument> =
  (mongoose.models['Organization'] as Model<OrganizationDocument> | undefined) ??
  mongoose.model<OrganizationDocument>('Organization', organizationSchema);
