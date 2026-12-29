import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';

export interface OutboxEventDocument extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId | null;
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  payload: Record<string, unknown>;
  status: 'PENDING' | 'PROCESSED' | 'FAILED';
  attempts: number;
  lastError: string | null;
  processedAt: Date | null;
  createdAt: Date;
}

const outboxEventSchema = new Schema<OutboxEventDocument>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      default: null,
    },
    eventType: { type: String, required: true, trim: true },
    aggregateType: { type: String, required: true, trim: true },
    aggregateId: { type: String, required: true, trim: true },
    payload: { type: Schema.Types.Mixed, required: true, default: {} },
    status: {
      type: String,
      enum: ['PENDING', 'PROCESSED', 'FAILED'],
      required: true,
      default: 'PENDING',
    },
    attempts: { type: Number, required: true, default: 0, min: 0 },
    lastError: { type: String, default: null },
    processedAt: { type: Date, default: null },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'outboxEvents',
  }
);

outboxEventSchema.index({ status: 1, createdAt: 1 });
outboxEventSchema.index({ organizationId: 1, createdAt: -1 });

export const OutboxEventModel: Model<OutboxEventDocument> =
  (mongoose.models['OutboxEvent'] as Model<OutboxEventDocument> | undefined) ??
  mongoose.model<OutboxEventDocument>('OutboxEvent', outboxEventSchema);
