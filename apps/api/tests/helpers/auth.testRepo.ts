import type {
  PasswordResetTokenRecord,
  PasswordResetTokenRepository,
  RefreshTokenRecord,
  RefreshTokenRepository,
  UserRecord,
  UserRepository,
} from '../../src/core/db/repositories/types.js';
import { fakeObjectId, type TestStores } from './types.js';

export function createTestAuthRepositories(
  stores: Pick<TestStores, 'users' | 'refreshTokens' | 'passwordResetTokens'>
): {
  users: UserRepository;
  refreshTokens: RefreshTokenRepository;
  passwordResetTokens: PasswordResetTokenRepository;
} {
  const { users, refreshTokens, passwordResetTokens } = stores;
  return {
    users: {
      async findById(id, opts) {
        const u = users.get(id);
        if (!u) return null;
        return opts?.includePasswordHash ? { ...u } : { ...u, passwordHash: '' };
      },
      async findByNormalizedEmail(email, opts) {
        const norm = email.trim().toLowerCase();
        for (const u of users.values()) {
          if (u.normalizedEmail === norm) {
            return opts?.includePasswordHash ? { ...u } : { ...u, passwordHash: '' };
          }
        }
        return null;
      },
      async create(data) {
        const now = new Date();
        const record: UserRecord = {
          id: fakeObjectId(),
          firstName: data.firstName,
          lastName: data.lastName,
          email: data.email,
          normalizedEmail: data.normalizedEmail,
          passwordHash: data.passwordHash,
          globalRole: data.globalRole,
          phoneNumber: data.phoneNumber,
          avatarUrl: null,
          isEmailVerified: data.isEmailVerified ?? false,
          isActive: data.isActive ?? true,
          lastLoginAt: null,
          passwordChangedAt: null,
          savedAddresses: [],
          createdAt: now,
          updatedAt: now,
        };
        users.set(record.id, record);
        return { ...record };
      },
      async updateLastLogin(id, at) {
        const u = users.get(id);
        if (u) {
          u.lastLoginAt = at;
          u.updatedAt = at;
        }
      },
      async updatePassword(id, passwordHash, changedAt) {
        const u = users.get(id);
        if (u) {
          u.passwordHash = passwordHash;
          u.passwordChangedAt = changedAt;
          u.updatedAt = changedAt;
        }
      },
    },
    refreshTokens: {
      async create(data) {
        const record: RefreshTokenRecord = {
          id: fakeObjectId(),
          ...data,
          createdAt: new Date(),
        };
        refreshTokens.set(record.tokenHash, record);
        return { ...record };
      },
      async findByTokenHash(tokenHash) {
        const rt = refreshTokens.get(tokenHash);
        return rt ? { ...rt } : null;
      },
      async consumeActiveToken(tokenHash, replacedByTokenHash, revokedAt) {
        const rt = refreshTokens.get(tokenHash);
        if (!rt || rt.revokedAt !== null || rt.expiresAt <= revokedAt) {
          return null;
        }
        rt.revokedAt = revokedAt;
        rt.replacedByTokenHash = replacedByTokenHash;
        return { ...rt };
      },
      async revokeFamily(familyId, revokedAt) {
        let count = 0;
        for (const rt of refreshTokens.values()) {
          if (rt.familyId === familyId && rt.revokedAt === null) {
            rt.revokedAt = revokedAt;
            count += 1;
          }
        }
        return count;
      },
      async revokeAllForUser(userId, revokedAt) {
        let count = 0;
        for (const rt of refreshTokens.values()) {
          if (rt.userId === userId && rt.revokedAt === null) {
            rt.revokedAt = revokedAt;
            count += 1;
          }
        }
        return count;
      },
    },
    passwordResetTokens: {
      async create(data) {
        const record: PasswordResetTokenRecord = {
          id: fakeObjectId(),
          userId: data.userId,
          tokenHash: data.tokenHash,
          expiresAt: data.expiresAt,
          usedAt: null,
          createdAt: new Date(),
        };
        passwordResetTokens.set(record.tokenHash, record);
        return { ...record };
      },
      async invalidateAllForUser(userId, usedAt) {
        for (const tok of passwordResetTokens.values()) {
          if (tok.userId === userId && tok.usedAt === null) {
            tok.usedAt = usedAt;
          }
        }
      },
      async consumeValidToken(tokenHash, now) {
        const tok = passwordResetTokens.get(tokenHash);
        if (!tok || tok.usedAt !== null || tok.expiresAt <= now) {
          return null;
        }
        tok.usedAt = now;
        return { ...tok };
      },
    },
  };
}
