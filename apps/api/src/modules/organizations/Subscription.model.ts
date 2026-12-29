import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import {
  PLAN_CODES,
  SUBSCRIPTION_STATUSES,
  type BillingCycle,
  type PlanCode,
  type SubscriptionStatus,
} from '@dispatchos/shared';

export interface SubscriptionDocument extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  planCode: PlanCode;
  billingCycle: BillingCycle;
  status: SubscriptionStatus;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  usageThisPeriod: {
    deliveriesCount: number;
  };
  cancelAtPeriodEnd: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const subscriptionSchema = new Schema<SubscriptionDocument>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    planCode: {
      type: String,
      enum: Object.values(PLAN_CODES),
      required: true,
      default: PLAN_CODES.FREE,
    },
    billingCycle: {
      type: String,
      enum: ['MONTHLY', 'ANNUAL'],
      required: true,
      default: 'MONTHLY',
    },
    status: {
      type: String,
      enum: Object.values(SUBSCRIPTION_STATUSES),
      required: true,
      default: SUBSCRIPTION_STATUSES.ACTIVE,
    },
    currentPeriodStart: { type: Date, required: true },
    currentPeriodEnd: { type: Date, required: true },
    usageThisPeriod: {
      deliveriesCount: { type: Number, required: true, default: 0, min: 0 },
    },
    cancelAtPeriodEnd: { type: Boolean, required: true, default: false },
  },
  {
    timestamps: true,
    collection: 'subscriptions',
  }
);

subscriptionSchema.index({ organizationId: 1 }, { unique: true });
subscriptionSchema.index({ status: 1, currentPeriodEnd: 1 });

export const SubscriptionModel: Model<SubscriptionDocument> =
  (mongoose.models['Subscription'] as Model<SubscriptionDocument> | undefined) ??
  mongoose.model<SubscriptionDocument>('Subscription', subscriptionSchema);
