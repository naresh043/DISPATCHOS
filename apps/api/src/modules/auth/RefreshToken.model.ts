import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';

export interface RefreshTokenDocument extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  tokenHash: string;
  familyId: string;
  replacedByTokenHash: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
  userAgent: string;
  ipAddress: string;
  createdAt: Date;
}

const refreshTokenSchema = new Schema<RefreshTokenDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    tokenHash: { type: String, required: true },
    familyId: { type: String, required: true },
    replacedByTokenHash: { type: String, default: null },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    userAgent: { type: String, default: '', maxlength: 512 },
    ipAddress: { type: String, default: '', maxlength: 64 },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'refreshTokens',
  }
);

refreshTokenSchema.index({ tokenHash: 1 }, { unique: true });
refreshTokenSchema.index({ familyId: 1 });
refreshTokenSchema.index({ userId: 1, revokedAt: 1 });
// expiresAt stores an absolute UTC timestamp; expireAfterSeconds: 0 expires exactly at expiresAt
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RefreshTokenModel: Model<RefreshTokenDocument> =
  (mongoose.models['RefreshToken'] as Model<RefreshTokenDocument> | undefined) ??
  mongoose.model<RefreshTokenDocument>('RefreshToken', refreshTokenSchema);
