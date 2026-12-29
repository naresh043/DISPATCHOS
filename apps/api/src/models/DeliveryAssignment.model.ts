import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import {
  ALL_ASSIGNMENT_STATUSES,
  ASSIGNMENT_STATUSES,
  DISPATCH_ASSIGNED_BY,
  type AssignmentStatus,
  type DispatchAssignedBy,
} from '@dispatchos/shared';

export interface ScoreBreakdownSubdoc {
  proximity: number;
  workload: number;
  capacity: number;
  zone: number;
  reliability: number;
  total: number;
}

export interface DeliveryAssignmentDocument extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  deliveryId: Types.ObjectId;
  driverId: Types.ObjectId;
  assignedBy: DispatchAssignedBy;
  assignedByUserId: Types.ObjectId | null;
  scoreBreakdown: ScoreBreakdownSubdoc | null;
  status: AssignmentStatus;
  attemptNumber: number;
  offeredAt: Date;
  expiresAt: Date;
  respondedAt: Date | null;
  rejectionReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const scoreBreakdownSchema = new Schema<ScoreBreakdownSubdoc>(
  {
    proximity: { type: Number, required: true, min: 0, max: 1 },
    workload: { type: Number, required: true, min: 0, max: 1 },
    capacity: { type: Number, required: true, min: 0, max: 1 },
    zone: { type: Number, required: true, min: 0, max: 1 },
    reliability: { type: Number, required: true, min: 0, max: 1 },
    total: { type: Number, required: true, min: 0, max: 1 },
  },
  { _id: false }
);

const deliveryAssignmentSchema = new Schema<DeliveryAssignmentDocument>(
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
    assignedBy: {
      type: String,
      enum: Object.values(DISPATCH_ASSIGNED_BY),
      required: true,
    },
    assignedByUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    scoreBreakdown: {
      type: scoreBreakdownSchema,
      default: null,
    },
    status: {
      type: String,
      enum: ALL_ASSIGNMENT_STATUSES,
      required: true,
      default: ASSIGNMENT_STATUSES.OFFERED,
    },
    attemptNumber: { type: Number, required: true, min: 1, default: 1 },
    offeredAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    respondedAt: { type: Date, default: null },
    rejectionReason: { type: String, default: null, maxlength: 300 },
  },
  {
    timestamps: true,
    collection: 'deliveryAssignments',
  }
);

// Database-level concurrency guard: at most ONE active OFFERED or ACCEPTED assignment per delivery
deliveryAssignmentSchema.index(
  { deliveryId: 1 },
  {
    name: 'uniq_delivery_offered',
    unique: true,
    partialFilterExpression: { status: ASSIGNMENT_STATUSES.OFFERED },
  }
);
deliveryAssignmentSchema.index(
  { deliveryId: 1 },
  {
    name: 'uniq_delivery_accepted',
    unique: true,
    partialFilterExpression: { status: ASSIGNMENT_STATUSES.ACCEPTED },
  }
);
deliveryAssignmentSchema.index({ organizationId: 1, deliveryId: 1, status: 1 });
deliveryAssignmentSchema.index({
  organizationId: 1,
  driverId: 1,
  status: 1,
  expiresAt: 1,
});
deliveryAssignmentSchema.index({ status: 1, expiresAt: 1 });

export const DeliveryAssignmentModel: Model<DeliveryAssignmentDocument> =
  (mongoose.models['DeliveryAssignment'] as
    | Model<DeliveryAssignmentDocument>
    | undefined) ??
  mongoose.model<DeliveryAssignmentDocument>(
    'DeliveryAssignment',
    deliveryAssignmentSchema
  );
