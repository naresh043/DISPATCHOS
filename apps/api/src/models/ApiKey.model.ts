import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';

export interface ApiKeyDocument extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  name: string;
  keyPrefix: string;
  keyHash: string;
  scopes: string[];
  webhookUrl: string | null;
  webhookSecretEncrypted: string | null;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const apiKeySchema = new Schema<ApiKeyDocument>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    keyPrefix: { type: String, required: true, trim: true },
    keyHash: { type: String, required: true },
    scopes: { type: [String], required: true, default: ['deliveries:write', 'deliveries:read'] },
    webhookUrl: { type: String, trim: true, default: null },
    webhookSecretEncrypted: { type: String, default: null, select: false },
    lastUsedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: 'apiKeys',
  }
);

apiKeySchema.index({ keyHash: 1 }, { unique: true });
apiKeySchema.index({ organizationId: 1, revokedAt: 1 });

export const ApiKeyModel: Model<ApiKeyDocument> =
  (mongoose.models['ApiKey'] as Model<ApiKeyDocument> | undefined) ??
  mongoose.model<ApiKeyDocument>('ApiKey', apiKeySchema);
