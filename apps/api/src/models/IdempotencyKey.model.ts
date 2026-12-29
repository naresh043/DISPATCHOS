import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface IdempotencyKeyDocument extends Document {
  scope: string;
  key: string;
  requestHash: string;
  responseStatus: number;
  responseBody: Record<string, unknown>;
  expiresAt: Date;
  createdAt: Date;
}

const idempotencyKeySchema = new Schema<IdempotencyKeyDocument>(
  {
    scope: { type: String, required: true, trim: true },
    key: { type: String, required: true, trim: true },
    requestHash: { type: String, required: true },
    responseStatus: { type: Number, required: true },
    responseBody: { type: Schema.Types.Mixed, required: true },
    expiresAt: { type: Date, required: true },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'idempotencyKeys',
  }
);

idempotencyKeySchema.index({ scope: 1, key: 1 }, { unique: true });
idempotencyKeySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const IdempotencyKeyModel: Model<IdempotencyKeyDocument> =
  (mongoose.models['IdempotencyKey'] as Model<IdempotencyKeyDocument> | undefined) ??
  mongoose.model<IdempotencyKeyDocument>('IdempotencyKey', idempotencyKeySchema);
