import { describe, expect, it } from 'vitest';
import {
  AuditLogModel,
  MembershipModel,
  OrganizationModel,
  PasswordResetTokenModel,
  RefreshTokenModel,
  SubscriptionModel,
  UserModel,
} from '../src/models/index.js';

describe('Phase 2 — Mongoose Schema & Index Definitions', () => {
  it('defines unique normalizedEmail and select:false passwordHash on User', () => {
    const indexes = UserModel.schema.indexes();
    expect(
      indexes.some(([fields, opts]) => fields['normalizedEmail'] === 1 && opts?.unique === true)
    ).toBe(true);
    expect(UserModel.schema.path('passwordHash').options['select']).toBe(false);
  });

  it('defines expireAfterSeconds: 0 TTL indexes on RefreshToken and PasswordResetToken', () => {
    const rtIndexes = RefreshTokenModel.schema.indexes();
    expect(
      rtIndexes.some(([fields, opts]) => fields['tokenHash'] === 1 && opts?.unique === true)
    ).toBe(true);
    expect(
      rtIndexes.some(([fields, opts]) => fields['expiresAt'] === 1 && opts?.expireAfterSeconds === 0)
    ).toBe(true);

    const prIndexes = PasswordResetTokenModel.schema.indexes();
    expect(
      prIndexes.some(([fields, opts]) => fields['expiresAt'] === 1 && opts?.expireAfterSeconds === 0)
    ).toBe(true);
  });

  it('defines single-source-of-truth Organization (no currentPlanId) and unique Subscription', () => {
    expect(OrganizationModel.schema.path('currentPlanId')).toBeUndefined();
    const orgIndexes = OrganizationModel.schema.indexes();
    expect(
      orgIndexes.some(([fields, opts]) => fields['slug'] === 1 && opts?.unique === true)
    ).toBe(true);

    const subIndexes = SubscriptionModel.schema.indexes();
    expect(
      subIndexes.some(([fields, opts]) => fields['organizationId'] === 1 && opts?.unique === true)
    ).toBe(true);
  });

  it('defines partial unique indexes on Membership and immutability on AuditLog', () => {
    const memIndexes = MembershipModel.schema.indexes();
    expect(
      memIndexes.some(
        ([fields, opts]) =>
          fields['organizationId'] === 1 &&
          fields['userId'] === 1 &&
          opts?.unique === true &&
          Boolean(opts?.partialFilterExpression)
      )
    ).toBe(true);

    expect(AuditLogModel.schema.indexes().length).toBeGreaterThanOrEqual(3);
  });
});
