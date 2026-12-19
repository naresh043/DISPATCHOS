import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import { ALL_GLOBAL_ROLES, GLOBAL_ROLES, type GlobalRole } from '@dispatchos/shared';

export interface SavedAddressDoc {
  _id?: Types.ObjectId;
  label: string;
  address: string;
  location: {
    type: 'Point';
    coordinates: [number, number];
  };
}

export interface UserDocument extends Document {
  _id: Types.ObjectId;
  firstName: string;
  lastName: string;
  email: string;
  normalizedEmail: string;
  passwordHash: string;
  globalRole: GlobalRole;
  phoneNumber: string;
  avatarUrl: string | null;
  isEmailVerified: boolean;
  isActive: boolean;
  lastLoginAt: Date | null;
  passwordChangedAt: Date | null;
  savedAddresses: SavedAddressDoc[];
  createdAt: Date;
  updatedAt: Date;
}

const savedAddressSchema = new Schema<SavedAddressDoc>(
  {
    label: { type: String, required: true, trim: true, maxlength: 80 },
    address: { type: String, required: true, trim: true, maxlength: 300 },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        required: true,
        default: 'Point',
      },
      coordinates: {
        type: [Number],
        required: true,
        validate: {
          validator: (coords: number[]) =>
            coords.length === 2 &&
            coords[0] !== undefined &&
            coords[1] !== undefined &&
            coords[0] >= -180 &&
            coords[0] <= 180 &&
            coords[1] >= -90 &&
            coords[1] <= 90,
          message: 'Invalid GeoJSON Point coordinates [lng, lat]',
        },
      },
    },
  },
  { _id: true }
);

const userSchema = new Schema<UserDocument>(
  {
    firstName: { type: String, required: true, trim: true, maxlength: 60 },
    lastName: { type: String, default: '', trim: true, maxlength: 60 },
    email: { type: String, required: true, trim: true, maxlength: 255 },
    normalizedEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      maxlength: 255,
    },
    passwordHash: { type: String, required: true, select: false },
    globalRole: {
      type: String,
      enum: ALL_GLOBAL_ROLES,
      required: true,
      default: GLOBAL_ROLES.USER,
    },
    phoneNumber: { type: String, required: true, trim: true, maxlength: 20 },
    avatarUrl: { type: String, default: null },
    isEmailVerified: { type: Boolean, required: true, default: false },
    isActive: { type: Boolean, required: true, default: true },
    lastLoginAt: { type: Date, default: null },
    passwordChangedAt: { type: Date, default: null },
    savedAddresses: { type: [savedAddressSchema], default: [] },
  },
  {
    timestamps: true,
    collection: 'users',
  }
);

userSchema.index({ normalizedEmail: 1 }, { unique: true });
userSchema.index({ globalRole: 1, isActive: 1 });

userSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete (ret as unknown as Record<string, unknown>)['passwordHash'];
    return ret;
  },
});

export const UserModel: Model<UserDocument> =
  (mongoose.models['User'] as Model<UserDocument> | undefined) ??
  mongoose.model<UserDocument>('User', userSchema);
