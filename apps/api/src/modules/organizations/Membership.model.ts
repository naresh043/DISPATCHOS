import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import {
  ALL_TENANT_ROLES,
  MEMBERSHIP_STATUSES,
  type MembershipStatus,
  type TenantRole,
} from '@dispatchos/shared';

export interface MembershipDocument extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  userId: Types.ObjectId | null;
  role: TenantRole;
  status: MembershipStatus;
  hubIds: Types.ObjectId[];
  invitedBy: Types.ObjectId | null;
  inviteEmail: string | null;
  inviteTokenHash: string | null;
  inviteExpiresAt: Date | null;
  joinedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const membershipSchema = new Schema<MembershipDocument>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    role: { type: String, enum: ALL_TENANT_ROLES, required: true },
    status: {
      type: String,
      enum: Object.values(MEMBERSHIP_STATUSES),
      required: true,
      default: MEMBERSHIP_STATUSES.INVITED,
    },
    hubIds: { type: [Schema.Types.ObjectId], default: [] },
    invitedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    inviteEmail: { type: String, default: null, lowercase: true, trim: true },
    inviteTokenHash: { type: String, default: null },
    inviteExpiresAt: { type: Date, default: null },
    joinedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: 'memberships',
  }
);

// Unique membership per user per org (partial so multiple pending unregistered email invites don't collide on null)
membershipSchema.index(
  { organizationId: 1, userId: 1 },
  {
    unique: true,
    partialFilterExpression: { userId: { $type: 'objectId' } },
  }
);
// Prevent duplicate pending invites to the same email in an org
membershipSchema.index(
  { organizationId: 1, inviteEmail: 1 },
  {
    unique: true,
    partialFilterExpression: {
      inviteEmail: { $type: 'string' },
      status: MEMBERSHIP_STATUSES.INVITED,
    },
  }
);
membershipSchema.index(
  { inviteTokenHash: 1 },
  {
    unique: true,
    partialFilterExpression: { inviteTokenHash: { $type: 'string' } },
  }
);
membershipSchema.index({ organizationId: 1, role: 1, status: 1 });
membershipSchema.index({ userId: 1, status: 1 });

export const MembershipModel: Model<MembershipDocument> =
  (mongoose.models['Membership'] as Model<MembershipDocument> | undefined) ??
  mongoose.model<MembershipDocument>('Membership', membershipSchema);
