import { describe, expect, it } from 'vitest';
import {
  ApiKeyModel,
  AuditLogModel,
  DeliveryAssignmentModel,
  DeliveryModel,
  DeliveryProofModel,
  DeliveryZoneModel,
  DriverModel,
  HubModel,
  IdempotencyKeyModel,
  LocationHistoryModel,
  MembershipModel,
  OrganizationModel,
  OutboxEventModel,
  PasswordResetTokenModel,
  RefreshTokenModel,
  SubscriptionModel,
  UserModel,
  VehicleModel,
} from '../src/core/db/models.js';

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

  it('defines 2dsphere and unique compound indexes on Phase 3 fleet collections', () => {
    const hubIndexes = HubModel.schema.indexes();
    expect(
      hubIndexes.some(
        ([fields, opts]) =>
          fields['organizationId'] === 1 &&
          fields['code'] === 1 &&
          opts?.unique === true
      )
    ).toBe(true);
    expect(hubIndexes.some(([fields]) => fields['location'] === '2dsphere')).toBe(true);

    const zoneIndexes = DeliveryZoneModel.schema.indexes();
    expect(zoneIndexes.some(([fields]) => fields['geometry'] === '2dsphere')).toBe(true);

    const vehicleIndexes = VehicleModel.schema.indexes();
    expect(
      vehicleIndexes.some(
        ([fields, opts]) =>
          fields['organizationId'] === 1 &&
          fields['plateNumber'] === 1 &&
          opts?.unique === true
      )
    ).toBe(true);

    const driverIndexes = DriverModel.schema.indexes();
    expect(
      driverIndexes.some(
        ([fields, opts]) =>
          fields['organizationId'] === 1 &&
          fields['userId'] === 1 &&
          opts?.unique === true
      )
    ).toBe(true);
    expect(
      driverIndexes.some(([fields]) => fields['currentLocation'] === '2dsphere')
    ).toBe(true);
  });

  it('defines unique trackingToken, partial externalReferenceId, ApiKey, Idempotency TTL, and Outbox indexes for Phase 4', () => {
    const delIndexes = DeliveryModel.schema.indexes();
    expect(
      delIndexes.some(
        ([fields, opts]) => fields['trackingToken'] === 1 && opts?.unique === true
      )
    ).toBe(true);
    expect(
      delIndexes.some(
        ([fields, opts]) =>
          fields['organizationId'] === 1 &&
          fields['externalReferenceId'] === 1 &&
          opts?.unique === true &&
          Boolean(opts?.partialFilterExpression)
      )
    ).toBe(true);

    const apiKeyIndexes = ApiKeyModel.schema.indexes();
    expect(
      apiKeyIndexes.some(
        ([fields, opts]) => fields['keyHash'] === 1 && opts?.unique === true
      )
    ).toBe(true);

    const idemIndexes = IdempotencyKeyModel.schema.indexes();
    expect(
      idemIndexes.some(
        ([fields, opts]) =>
          fields['scope'] === 1 && fields['key'] === 1 && opts?.unique === true
      )
    ).toBe(true);
    expect(
      idemIndexes.some(
        ([fields, opts]) =>
          fields['expiresAt'] === 1 && opts?.expireAfterSeconds === 0
      )
    ).toBe(true);

    expect(OutboxEventModel.schema.indexes().length).toBeGreaterThanOrEqual(2);
  });

  it('defines partial unique OFFERED/ACCEPTED indexes and timeout sweep index on DeliveryAssignment (Phase 5)', () => {
    const indexes = DeliveryAssignmentModel.schema.indexes();
    expect(
      indexes.some(
        ([fields, opts]) =>
          fields['deliveryId'] === 1 &&
          opts?.unique === true &&
          (opts?.partialFilterExpression as Record<string, unknown> | undefined)?.['status'] ===
            'OFFERED'
      )
    ).toBe(true);
    expect(
      indexes.some(
        ([fields, opts]) =>
          fields['deliveryId'] === 1 &&
          opts?.unique === true &&
          (opts?.partialFilterExpression as Record<string, unknown> | undefined)?.['status'] ===
            'ACCEPTED'
      )
    ).toBe(true);
    expect(
      indexes.some(
        ([fields]) => fields['status'] === 1 && fields['expiresAt'] === 1
      )
    ).toBe(true);
  });

  it('defines 2dsphere, trail, and 7-day TTL indexes on LocationHistory (Phase 6)', () => {
    const indexes = LocationHistoryModel.schema.indexes();
    expect(indexes.some(([fields]) => fields['location'] === '2dsphere')).toBe(true);
    expect(
      indexes.some(
        ([fields]) => fields['deliveryId'] === 1 && fields['recordedAt'] === 1
      )
    ).toBe(true);
    expect(
      indexes.some(
        ([fields, opts]) =>
          fields['expiresAt'] === 1 && opts?.expireAfterSeconds === 0
      )
    ).toBe(true);
  });

  it('defines unique deliveryId index and select:false secret fields on DeliveryProof (Phase 7)', () => {
    const indexes = DeliveryProofModel.schema.indexes();
    expect(
      indexes.some(([fields, opts]) => fields['deliveryId'] === 1 && opts?.unique === true)
    ).toBe(true);
    expect(DeliveryProofModel.schema.path('otpHash').options['select']).toBe(false);
    expect(DeliveryProofModel.schema.path('otpSalt').options['select']).toBe(false);
    expect(DeliveryProofModel.schema.path('otpCiphertext').options['select']).toBe(false);
    expect(DeliveryProofModel.schema.path('photoKey').options['select']).toBe(false);
    expect(DeliveryProofModel.schema.path('signatureKey').options['select']).toBe(false);
  });
});
