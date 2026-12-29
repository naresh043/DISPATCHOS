import { Types } from 'mongoose';
import {
  asSession,
  isValidObjectId,
} from '../../core/db/repositories/mongooseHelpers.js';
import type {
  PasswordResetTokenRecord,
  PasswordResetTokenRepository,
  RefreshTokenRecord,
  RefreshTokenRepository,
  UserRecord,
  UserRepository,
} from '../../core/db/repositories/types.js';
import {
  PasswordResetTokenModel,
  type PasswordResetTokenDocument,
} from './PasswordResetToken.model.js';
import {
  RefreshTokenModel,
  type RefreshTokenDocument,
} from './RefreshToken.model.js';
import { UserModel, type UserDocument } from './User.model.js';

function mapUser(doc: UserDocument): UserRecord {
  return {
    id: doc._id.toString(),
    firstName: doc.firstName,
    lastName: doc.lastName,
    email: doc.email,
    normalizedEmail: doc.normalizedEmail,
    passwordHash: doc.passwordHash ?? '',
    globalRole: doc.globalRole,
    phoneNumber: doc.phoneNumber,
    avatarUrl: doc.avatarUrl,
    isEmailVerified: doc.isEmailVerified,
    isActive: doc.isActive,
    lastLoginAt: doc.lastLoginAt,
    passwordChangedAt: doc.passwordChangedAt,
    savedAddresses: doc.savedAddresses.map((addr) => ({
      id: addr._id?.toString() ?? '',
      label: addr.label,
      address: addr.address,
      location: addr.location,
    })),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function mapRefreshToken(doc: RefreshTokenDocument): RefreshTokenRecord {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    tokenHash: doc.tokenHash,
    familyId: doc.familyId,
    replacedByTokenHash: doc.replacedByTokenHash,
    expiresAt: doc.expiresAt,
    revokedAt: doc.revokedAt,
    userAgent: doc.userAgent,
    ipAddress: doc.ipAddress,
    createdAt: doc.createdAt,
  };
}

function mapPasswordReset(
  doc: PasswordResetTokenDocument
): PasswordResetTokenRecord {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    tokenHash: doc.tokenHash,
    expiresAt: doc.expiresAt,
    usedAt: doc.usedAt,
    createdAt: doc.createdAt,
  };
}

export function createAuthRepositories(): {
  users: UserRepository;
  refreshTokens: RefreshTokenRepository;
  passwordResetTokens: PasswordResetTokenRepository;
} {
  return {
    users: {
      async findById(id, opts) {
        if (!isValidObjectId(id)) return null;
        const query = UserModel.findById(id).session(
          asSession(opts?.session) ?? null
        );
        if (opts?.includePasswordHash) query.select('+passwordHash');
        const doc = await query.exec();
        return doc ? mapUser(doc) : null;
      },
      async findByNormalizedEmail(email, opts) {
        const query = UserModel.findOne({
          normalizedEmail: email.trim().toLowerCase(),
        }).session(asSession(opts?.session) ?? null);
        if (opts?.includePasswordHash) query.select('+passwordHash');
        const doc = await query.exec();
        return doc ? mapUser(doc) : null;
      },
      async create(data, session) {
        const [doc] = await UserModel.create([data], {
          session: asSession(session),
        });
        if (!doc) throw new Error('Failed to create user');
        return mapUser(doc);
      },
      async updateLastLogin(id, at, session) {
        if (!isValidObjectId(id)) return;
        await UserModel.updateOne(
          { _id: id },
          { $set: { lastLoginAt: at } },
          { session: asSession(session) }
        ).exec();
      },
      async updatePassword(id, passwordHash, changedAt, session) {
        if (!isValidObjectId(id)) return;
        await UserModel.updateOne(
          { _id: id },
          { $set: { passwordHash, passwordChangedAt: changedAt } },
          { session: asSession(session) }
        ).exec();
      },
    },

    refreshTokens: {
      async create(data, session) {
        const [doc] = await RefreshTokenModel.create(
          [
            {
              ...data,
              userId: new Types.ObjectId(data.userId),
            },
          ],
          { session: asSession(session) }
        );
        if (!doc) throw new Error('Failed to create refresh token');
        return mapRefreshToken(doc);
      },
      async findByTokenHash(tokenHash, session) {
        const doc = await RefreshTokenModel.findOne({ tokenHash })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapRefreshToken(doc) : null;
      },
      async consumeActiveToken(
        tokenHash,
        replacedByTokenHash,
        revokedAt,
        session
      ) {
        const doc = await RefreshTokenModel.findOneAndUpdate(
          {
            tokenHash,
            revokedAt: null,
            expiresAt: { $gt: revokedAt },
          },
          {
            $set: {
              revokedAt,
              replacedByTokenHash,
            },
          },
          { new: true, session: asSession(session) }
        ).exec();
        return doc ? mapRefreshToken(doc) : null;
      },
      async revokeFamily(familyId, revokedAt, session) {
        const res = await RefreshTokenModel.updateMany(
          { familyId, revokedAt: null },
          { $set: { revokedAt } },
          { session: asSession(session) }
        ).exec();
        return res.modifiedCount;
      },
      async revokeAllForUser(userId, revokedAt, session) {
        if (!isValidObjectId(userId)) return 0;
        const res = await RefreshTokenModel.updateMany(
          { userId: new Types.ObjectId(userId), revokedAt: null },
          { $set: { revokedAt } },
          { session: asSession(session) }
        ).exec();
        return res.modifiedCount;
      },
    },

    passwordResetTokens: {
      async create(data, session) {
        const [doc] = await PasswordResetTokenModel.create(
          [
            {
              userId: new Types.ObjectId(data.userId),
              tokenHash: data.tokenHash,
              expiresAt: data.expiresAt,
              usedAt: null,
            },
          ],
          { session: asSession(session) }
        );
        if (!doc) throw new Error('Failed to create password reset token');
        return mapPasswordReset(doc);
      },
      async invalidateAllForUser(userId, usedAt, session) {
        if (!isValidObjectId(userId)) return;
        await PasswordResetTokenModel.updateMany(
          { userId: new Types.ObjectId(userId), usedAt: null },
          { $set: { usedAt } },
          { session: asSession(session) }
        ).exec();
      },
      async consumeValidToken(tokenHash, now, session) {
        const doc = await PasswordResetTokenModel.findOneAndUpdate(
          { tokenHash, usedAt: null, expiresAt: { $gt: now } },
          { $set: { usedAt: now } },
          { new: true, session: asSession(session) }
        ).exec();
        return doc ? mapPasswordReset(doc) : null;
      },
    },
  };
}
