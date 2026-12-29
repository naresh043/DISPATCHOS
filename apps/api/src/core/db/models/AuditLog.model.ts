import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';

export interface AuditLogDocument extends Document {
  _id: Types.ObjectId;
  actorUserId: Types.ObjectId | null;
  organizationId: Types.ObjectId | null;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata: Record<string, unknown>;
  ipAddress: string;
  userAgent: string;
  requestId: string;
  createdAt: Date;
}

const auditLogSchema = new Schema<AuditLogDocument>(
  {
    actorUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      default: null,
    },
    actorRole: { type: String, required: true, maxlength: 40 },
    action: { type: String, required: true, maxlength: 80 },
    resourceType: { type: String, required: true, maxlength: 60 },
    resourceId: { type: String, required: true, maxlength: 120 },
    metadata: { type: Schema.Types.Mixed, default: {} },
    ipAddress: { type: String, default: '', maxlength: 64 },
    userAgent: { type: String, default: '', maxlength: 512 },
    requestId: { type: String, default: '', maxlength: 128 },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'auditLogs',
  }
);

// Enforce append-only immutability at the Mongoose middleware layer
const rejectMutation = function () {
  throw new Error('AuditLog records are immutable and cannot be modified or deleted.');
};
auditLogSchema.pre('updateOne', rejectMutation);
auditLogSchema.pre('updateMany', rejectMutation);
auditLogSchema.pre('findOneAndUpdate', rejectMutation);
auditLogSchema.pre('deleteOne', rejectMutation);
auditLogSchema.pre('deleteMany', rejectMutation);
auditLogSchema.pre('findOneAndDelete', rejectMutation);

auditLogSchema.index({ organizationId: 1, createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });
auditLogSchema.index({ actorUserId: 1, createdAt: -1 });

export const AuditLogModel: Model<AuditLogDocument> =
  (mongoose.models['AuditLog'] as Model<AuditLogDocument> | undefined) ??
  mongoose.model<AuditLogDocument>('AuditLog', auditLogSchema);
