import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { Logger } from 'pino';
import {
  ASSIGNMENT_STATUSES,
  DELIVERY_STATUSES,
  ERROR_CODES,
  PAYMENT_STATUSES,
  PERMISSIONS,
  TENANT_ROLES,
  assertDeliveryTransition,
  assertPaymentTransition,
  hasPermissionInList,
  haversineDistanceKm,
  type CompleteDeliveryInput,
  type DeliveryDto,
  type DeliveryProofSummaryDto,
  type DeliveryStatus,
  type FailDeliveryInput,
  type SettlePaymentInput,
  type UploadProofInput,
} from '@dispatchos/shared';
import type { EmailService } from '../../core/adapters/email/emailService.js';
import {
  decodeAndValidateImageBase64,
  type StorageAdapter,
} from '../../core/adapters/storage/storageAdapter.js';
import type { AppEnv } from '../../core/config/env.js';
import {
  toDeliveryDto,
  toDeliveryProofSummaryDto,
} from '../../core/db/mappers.js';
import type {
  DeliveryProofRecord,
  DeliveryRecord,
  Phase2Repositories,
  UserRecord,
} from '../../core/db/repositories/types.js';
import {
  NoopRealtimeEmitter,
  type RealtimeEmitter,
} from '../../core/realtime/socketGateway.js';
import type { TenantContext } from '../../core/types/express.js';
import { AppError } from '../../core/utils/AppError.js';
import {
  decryptSecret,
  encryptSecret,
  sha256Hex,
} from '../../core/utils/crypto.js';
import type { RequestMeta } from '../auth/auth.service.js';

export const OTP_MAX_ATTEMPTS = 5;
export const OTP_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours

function generateSixDigitOtp(): string {
  return String(randomInt(100_000, 1_000_000));
}

function hashOtp(otp: string, salt: string): string {
  return sha256Hex(`${otp}:${salt}`);
}

function safeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

const FAILURE_ELIGIBLE_STATUSES = new Set<DeliveryStatus>([
  DELIVERY_STATUSES.PICKUP_EN_ROUTE,
  DELIVERY_STATUSES.PICKED_UP,
  DELIVERY_STATUSES.IN_TRANSIT,
  DELIVERY_STATUSES.ARRIVED,
]);

const OTP_VIEWABLE_STATUSES = new Set<DeliveryStatus>([
  DELIVERY_STATUSES.ASSIGNED,
  DELIVERY_STATUSES.PICKUP_EN_ROUTE,
  DELIVERY_STATUSES.PICKED_UP,
  DELIVERY_STATUSES.IN_TRANSIT,
  DELIVERY_STATUSES.ARRIVED,
]);

export class PodService {
  private readonly env: AppEnv;
  private readonly repos: Phase2Repositories;
  private readonly storage: StorageAdapter;
  private readonly emailService: EmailService;
  private readonly realtime: RealtimeEmitter;
  private readonly logger?: Logger;

  constructor(options: {
    env: AppEnv;
    repos: Phase2Repositories;
    storage: StorageAdapter;
    emailService: EmailService;
    realtime?: RealtimeEmitter;
    logger?: Logger;
  }) {
    this.env = options.env;
    this.repos = options.repos;
    this.storage = options.storage;
    this.emailService = options.emailService;
    this.realtime = options.realtime ?? new NoopRealtimeEmitter();
    this.logger = options.logger;
  }

  private async getAuthorizedDelivery(
    tenant: TenantContext,
    actorUser: UserRecord,
    deliveryId: string,
    opts?: { requireAssignedDriverOrOps?: boolean }
  ): Promise<DeliveryRecord> {
    const delivery = await this.repos.deliveries.findByOrgAndId(
      tenant.organizationId,
      deliveryId
    );
    if (!delivery) {
      throw new AppError({
        code: ERROR_CODES.DELIVERY_NOT_FOUND,
        message: 'Delivery not found',
      });
    }

    if (
      tenant.role === TENANT_ROLES.HUB_MANAGER &&
      !tenant.hubIds.includes(delivery.hubId)
    ) {
      throw new AppError({
        code: ERROR_CODES.HUB_SCOPE_DENIED,
        message: 'Delivery belongs to a hub outside your assigned scope',
      });
    }

    if (tenant.role === TENANT_ROLES.CUSTOMER) {
      if (opts?.requireAssignedDriverOrOps || delivery.customerId !== actorUser.id) {
        throw new AppError({
          code: ERROR_CODES.FORBIDDEN_INSUFFICIENT_PERMISSION,
          message: 'You are not authorized to access this delivery proof',
        });
      }
    }

    if (tenant.role === TENANT_ROLES.DELIVERY_PARTNER) {
      const driver = await this.repos.drivers.findByOrgAndUser(
        tenant.organizationId,
        actorUser.id
      );
      if (!driver || delivery.assignedDriverId !== driver.id) {
        throw new AppError({
          code: ERROR_CODES.FORBIDDEN_INSUFFICIENT_PERMISSION,
          message: 'You can only manage deliveries assigned to you',
        });
      }
    }

    return delivery;
  }

  /**
   * Idempotently ensures a hashed 6-digit OTP exists for an active delivery.
   * Sends the plaintext OTP strictly to verified customer email channel (if configured).
   */
  public async ensureOtpGenerated(
    delivery: DeliveryRecord,
    opts?: { now?: Date; forceRegenerate?: boolean }
  ): Promise<DeliveryProofRecord> {
    const existing = await this.repos.proofs.findByDeliveryId(
      delivery.organizationId,
      delivery.id,
      { includeSecrets: true }
    );
    if (existing && !opts?.forceRegenerate) {
      return existing;
    }

    const now = opts?.now ?? new Date();
    const otp = generateSixDigitOtp();
    const otpSalt = randomBytes(16).toString('hex');
    const otpHash = hashOtp(otp, otpSalt);
    const otpCiphertext = encryptSecret(otp, this.env.OTP_ENCRYPTION_KEY);
    const otpExpiresAt = new Date(now.getTime() + OTP_TTL_MS);

    let proof: DeliveryProofRecord;
    if (existing && opts?.forceRegenerate) {
      const updated = await this.repos.proofs.updateByDeliveryId(
        delivery.organizationId,
        delivery.id,
        {
          otpHash,
          otpSalt,
          otpCiphertext,
          otpExpiresAt,
          otpAttempts: 0,
          otpVerifiedAt: null,
        }
      );
      proof = updated ?? existing;
    } else {
      proof = await this.repos.proofs.upsertForDelivery({
        organizationId: delivery.organizationId,
        deliveryId: delivery.id,
        driverId: delivery.assignedDriverId ?? delivery.hubId,
        otpHash,
        otpSalt,
        otpCiphertext,
        otpExpiresAt,
        otpAttempts: 0,
        otpVerifiedAt: null,
        isOverridden: false,
        overrideByUserId: null,
        overrideReason: null,
        photoUrl: null,
        photoKey: null,
        photoMimeType: null,
        signatureUrl: null,
        signatureKey: null,
        signatureMimeType: null,
        verifiedLocation: null,
        dropoffDistanceMeters: null,
        failureReason: null,
        notes: null,
      });
    }

    // Dispatch OTP strictly to verified customer/recipient email channel
    const recipientEmail =
      delivery.dropoff.contactEmail ??
      (delivery.customerId
        ? (await this.repos.users.findById(delivery.customerId))?.email
        : null);

    if (recipientEmail) {
      await this.emailService
        .sendEmail({
          to: recipientEmail,
          subject: `DispatchOS Delivery OTP — TRK-${delivery.trackingToken.slice(0, 8).toUpperCase()}`,
          text: `Your 6-digit delivery handover OTP is ${otp}. Share this code ONLY with your delivery partner upon arrival. It expires at ${otpExpiresAt.toISOString()}.`,
          html: `<p>Your 6-digit delivery handover OTP is <strong style="font-size:20px;letter-spacing:4px;">${otp}</strong>.</p><p>Share this code <strong>only</strong> with your delivery partner when receiving your package.</p><p><small>Expires: ${otpExpiresAt.toUTCString()}</small></p>`,
        })
        .catch((err) => {
          this.logger?.warn(
            { err: err instanceof Error ? err.message : String(err) },
            'Failed to send delivery OTP email (non-fatal)'
          );
        });
    }

    return proof;
  }

  /**
   * Authenticated Customer-only endpoint: retrieves the handover OTP for an owned active order.
   * NEVER exposed publicly on /track/:trackingToken or to dispatchers/drivers.
   */
  public async getCustomerOtp(
    actorUser: UserRecord,
    deliveryId: string
  ): Promise<{ otp: string; expiresAt: string; verified: boolean }> {
    const delivery = await this.repos.deliveries.findByCustomerAndId(
      actorUser.id,
      deliveryId
    );
    if (!delivery) {
      throw new AppError({
        code: ERROR_CODES.DELIVERY_NOT_FOUND,
        message: 'Delivery not found for your account',
      });
    }
    if (!OTP_VIEWABLE_STATUSES.has(delivery.deliveryStatus)) {
      throw new AppError({
        code: ERROR_CODES.INVALID_STATE_TRANSITION,
        message: `Delivery OTP is unavailable when status is "${delivery.deliveryStatus}"`,
      });
    }

    const proof = await this.ensureOtpGenerated(delivery);
    if (proof.otpVerifiedAt) {
      return {
        otp: '••••••',
        expiresAt: proof.otpExpiresAt.toISOString(),
        verified: true,
      };
    }
    if (proof.otpAttempts >= OTP_MAX_ATTEMPTS) {
      throw new AppError({
        code: ERROR_CODES.OTP_LOCKED_MAX_ATTEMPTS,
        message: 'Delivery OTP is locked after too many failed attempts. Contact support for dispatcher override.',
      });
    }
    if (!proof.otpCiphertext) {
      throw new AppError({
        code: ERROR_CODES.OTP_EXPIRED,
        message: 'Delivery OTP is no longer available',
      });
    }

    const plaintext = decryptSecret(
      proof.otpCiphertext,
      this.env.OTP_ENCRYPTION_KEY
    );
    return {
      otp: plaintext,
      expiresAt: proof.otpExpiresAt.toISOString(),
      verified: false,
    };
  }

  public async getProofSummary(
    tenant: TenantContext,
    actorUser: UserRecord,
    deliveryId: string
  ): Promise<DeliveryProofSummaryDto | null> {
    const delivery = await this.getAuthorizedDelivery(
      tenant,
      actorUser,
      deliveryId
    );
    const proof = await this.repos.proofs.findByDeliveryId(
      delivery.organizationId,
      delivery.id
    );
    return proof ? toDeliveryProofSummaryDto(proof) : null;
  }

  public async getProofFile(
    tenant: TenantContext,
    actorUser: UserRecord,
    deliveryId: string,
    kind: 'photo' | 'signature'
  ): Promise<{ buffer: Buffer; mimeType: string }> {
    const delivery = await this.getAuthorizedDelivery(
      tenant,
      actorUser,
      deliveryId
    );
    const proof = await this.repos.proofs.findByDeliveryId(
      delivery.organizationId,
      delivery.id,
      { includeSecrets: true }
    );
    const key = kind === 'photo' ? proof?.photoKey : proof?.signatureKey;
    const mimeType =
      (kind === 'photo' ? proof?.photoMimeType : proof?.signatureMimeType) ??
      'image/png';

    if (!proof || !key) {
      throw new AppError({
        code: ERROR_CODES.RESOURCE_NOT_FOUND,
        message: `Proof ${kind} not uploaded for this delivery`,
      });
    }

    const buffer = await this.storage.getObject(key);
    if (!buffer) {
      throw new AppError({
        code: ERROR_CODES.RESOURCE_NOT_FOUND,
        message: `Proof ${kind} file not found in storage`,
      });
    }
    return { buffer, mimeType };
  }

  private async verifyOtpInternal(params: {
    delivery: DeliveryRecord;
    otp: string;
    now: Date;
  }): Promise<DeliveryProofRecord> {
    const { delivery, otp, now } = params;
    const proof = await this.ensureOtpGenerated(delivery, { now });

    if (proof.otpVerifiedAt) {
      return proof;
    }
    if (proof.otpExpiresAt <= now) {
      await this.repos.proofs.updateByDeliveryId(
        delivery.organizationId,
        delivery.id,
        { otpCiphertext: null }
      );
      throw new AppError({
        code: ERROR_CODES.OTP_EXPIRED,
        message: 'Delivery OTP has expired. Request a dispatcher override.',
      });
    }
    if (proof.otpAttempts >= OTP_MAX_ATTEMPTS) {
      throw new AppError({
        code: ERROR_CODES.OTP_LOCKED_MAX_ATTEMPTS,
        message: `OTP locked after ${OTP_MAX_ATTEMPTS} invalid attempts. Dispatcher override required.`,
      });
    }

    const candidateHash = hashOtp(otp.trim(), proof.otpSalt);
    if (!safeHexEqual(candidateHash, proof.otpHash)) {
      const bumped = await this.repos.proofs.incrementOtpAttempts(
        delivery.organizationId,
        delivery.id
      );
      const attempts = bumped?.otpAttempts ?? proof.otpAttempts + 1;
      if (attempts >= OTP_MAX_ATTEMPTS) {
        await this.repos.proofs.updateByDeliveryId(
          delivery.organizationId,
          delivery.id,
          { otpCiphertext: null }
        );
        throw new AppError({
          code: ERROR_CODES.OTP_LOCKED_MAX_ATTEMPTS,
          message: `OTP locked after ${OTP_MAX_ATTEMPTS} invalid attempts. Dispatcher override required.`,
          details: { attempts, maxAttempts: OTP_MAX_ATTEMPTS },
        });
      }
      throw new AppError({
        code: ERROR_CODES.OTP_INVALID,
        message: `Invalid OTP (${OTP_MAX_ATTEMPTS - attempts} attempt${OTP_MAX_ATTEMPTS - attempts === 1 ? '' : 's'} remaining)`,
        details: { attempts, remaining: OTP_MAX_ATTEMPTS - attempts },
      });
    }

    // Valid OTP — record verification timestamp & immediately wipe short-lived ciphertext
    const verified = await this.repos.proofs.updateByDeliveryId(
      delivery.organizationId,
      delivery.id,
      { otpVerifiedAt: now, otpCiphertext: null }
    );
    return verified ?? proof;
  }

  public async verifyOtp(
    tenant: TenantContext,
    actorUser: UserRecord,
    deliveryId: string,
    otp: string,
    now = new Date()
  ): Promise<DeliveryProofSummaryDto> {
    const delivery = await this.getAuthorizedDelivery(
      tenant,
      actorUser,
      deliveryId,
      { requireAssignedDriverOrOps: true }
    );
    const updated = await this.verifyOtpInternal({ delivery, otp, now });
    return toDeliveryProofSummaryDto(updated);
  }

  public async uploadProofArtifacts(
    tenant: TenantContext,
    actorUser: UserRecord,
    deliveryId: string,
    input: UploadProofInput
  ): Promise<DeliveryProofSummaryDto> {
    const delivery = await this.getAuthorizedDelivery(
      tenant,
      actorUser,
      deliveryId,
      { requireAssignedDriverOrOps: true }
    );
    await this.ensureOtpGenerated(delivery);

    const patch: Partial<
      Omit<
        DeliveryProofRecord,
        'id' | 'organizationId' | 'deliveryId' | 'createdAt' | 'updatedAt'
      >
    > = {};

    if (input.photoBase64) {
      let decoded;
      try {
        decoded = decodeAndValidateImageBase64(input.photoBase64);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Invalid image file';
        const isTooLarge = message.toLowerCase().includes('5 mb');
        throw new AppError({
          code: isTooLarge
            ? ERROR_CODES.FILE_TOO_LARGE
            : ERROR_CODES.INVALID_FILE_TYPE,
          message,
        });
      }
      const key = `${delivery.organizationId}/${delivery.id}/photo-${Date.now()}.${decoded.extension}`;
      await this.storage.putObject({
        key,
        buffer: decoded.buffer,
        mimeType: decoded.mimeType,
      });
      patch.photoKey = key;
      patch.photoMimeType = decoded.mimeType;
      patch.photoUrl = `/deliveries/${delivery.id}/proof/files/photo`;
    }

    if (input.signatureBase64) {
      let decoded;
      try {
        decoded = decodeAndValidateImageBase64(input.signatureBase64);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Invalid signature file';
        const isTooLarge = message.toLowerCase().includes('5 mb');
        throw new AppError({
          code: isTooLarge
            ? ERROR_CODES.FILE_TOO_LARGE
            : ERROR_CODES.INVALID_FILE_TYPE,
          message,
        });
      }
      const key = `${delivery.organizationId}/${delivery.id}/sig-${Date.now()}.${decoded.extension}`;
      await this.storage.putObject({
        key,
        buffer: decoded.buffer,
        mimeType: decoded.mimeType,
      });
      patch.signatureKey = key;
      patch.signatureMimeType = decoded.mimeType;
      patch.signatureUrl = `/deliveries/${delivery.id}/proof/files/signature`;
    }

    if (input.location) {
      patch.verifiedLocation = input.location;
      patch.dropoffDistanceMeters = Math.round(
        haversineDistanceKm(
          input.location.coordinates,
          delivery.dropoff.location.coordinates
        ) * 1000
      );
    }
    if (input.notes !== undefined) {
      patch.notes = input.notes.trim() || null;
    }

    const updated = await this.repos.proofs.updateByDeliveryId(
      delivery.organizationId,
      delivery.id,
      patch
    );
    if (!updated) {
      throw new AppError({
        code: ERROR_CODES.RESOURCE_NOT_FOUND,
        message: 'Delivery proof record not found',
      });
    }
    return toDeliveryProofSummaryDto(updated);
  }

  public async completeDelivery(
    tenant: TenantContext,
    actorUser: UserRecord,
    deliveryId: string,
    input: CompleteDeliveryInput,
    meta: RequestMeta,
    now = new Date()
  ): Promise<{ delivery: DeliveryDto; proof: DeliveryProofSummaryDto }> {
    const delivery = await this.getAuthorizedDelivery(
      tenant,
      actorUser,
      deliveryId,
      { requireAssignedDriverOrOps: true }
    );
    assertDeliveryTransition(delivery.deliveryStatus, DELIVERY_STATUSES.DELIVERED);

    let proof = await this.ensureOtpGenerated(delivery, { now });
    const isOverride = Boolean(input.overrideReason);

    if (isOverride) {
      if (!hasPermissionInList(tenant.permissions, PERMISSIONS.POD_OVERRIDE)) {
        throw new AppError({
          code: ERROR_CODES.FORBIDDEN_INSUFFICIENT_PERMISSION,
          message: 'You do not have permission to override Proof of Delivery OTP',
        });
      }
    } else {
      if (input.otp) {
        proof = await this.verifyOtpInternal({ delivery, otp: input.otp, now });
      }
      if (tenant.organization.settings.requireOtpPod && !proof.otpVerifiedAt) {
        throw new AppError({
          code: ERROR_CODES.POD_OTP_REQUIRED,
          message: 'A verified 6-digit customer OTP is required to complete this delivery',
        });
      }
      if (tenant.organization.settings.requirePhotoPod && !proof.photoUrl) {
        throw new AppError({
          code: ERROR_CODES.POD_PHOTO_REQUIRED,
          message: 'A delivery photo is required by organization POD policy',
        });
      }
    }

    const dropoffDistanceMeters = Math.round(
      haversineDistanceKm(
        input.location.coordinates,
        delivery.dropoff.location.coordinates
      ) * 1000
    );

    const result = await this.repos.runInTransaction(async (session) => {
      // Wipe OTP ciphertext upon completion regardless of override/verify path
      const updatedProof = await this.repos.proofs.updateByDeliveryId(
        delivery.organizationId,
        delivery.id,
        {
          verifiedLocation: input.location,
          dropoffDistanceMeters,
          ...(isOverride
            ? {
                isOverridden: true,
                overrideByUserId: actorUser.id,
                overrideReason: input.overrideReason!.trim(),
                otpCiphertext: null,
              }
            : { otpCiphertext: null }),
          ...(input.notes !== undefined ? { notes: input.notes.trim() || null } : {}),
        },
        session
      );

      // Delivery transitions ARRIVED -> DELIVERED while paymentStatus stays strictly INDEPENDENT!
      const updatedDelivery = await this.repos.deliveries.transitionStatus({
        organizationId: delivery.organizationId,
        deliveryId: delivery.id,
        expectedCurrentStatus: delivery.deliveryStatus,
        toStatus: DELIVERY_STATUSES.DELIVERED,
        deliveredAt: now,
        historyEntry: {
          from: delivery.deliveryStatus,
          to: DELIVERY_STATUSES.DELIVERED,
          actorId: actorUser.id,
          actorRole: tenant.role,
          reason: isOverride
            ? `POD override: ${input.overrideReason!.trim()}`
            : 'Delivered with verified Proof of Delivery',
          timestamp: now,
        },
        session,
      });
      if (!updatedDelivery) {
        throw new AppError({
          code: ERROR_CODES.INVALID_STATE_TRANSITION,
          message: 'Delivery state changed concurrently; please retry',
        });
      }

      if (delivery.assignedDriverId) {
        await this.repos.drivers.adjustCounters(
          delivery.organizationId,
          delivery.assignedDriverId,
          { activeDeliveryDelta: -1, totalDeliveriesDelta: 1 },
          session
        );
      }

      const activeAssignment =
        await this.repos.assignments.findActiveAcceptedByDelivery(
          delivery.organizationId,
          delivery.id,
          session
        );
      if (activeAssignment) {
        await this.repos.assignments.transitionStatus({
          organizationId: delivery.organizationId,
          assignmentId: activeAssignment.id,
          expectedStatus: ASSIGNMENT_STATUSES.ACCEPTED,
          toStatus: ASSIGNMENT_STATUSES.COMPLETED,
          respondedAt: now,
          session,
        });
      }

      await this.repos.outboxEvents.append(
        {
          organizationId: delivery.organizationId,
          eventType: 'delivery.completed',
          aggregateType: 'Delivery',
          aggregateId: updatedDelivery.id,
          payload: {
            deliveryId: updatedDelivery.id,
            trackingToken: updatedDelivery.trackingToken,
            isOverridden: isOverride,
            dropoffDistanceMeters,
            paymentMethod: updatedDelivery.paymentMethod,
            paymentStatus: updatedDelivery.paymentStatus,
          },
        },
        session
      );

      await this.repos.auditLogs.append(
        {
          actorUserId: actorUser.id,
          organizationId: delivery.organizationId,
          actorRole: tenant.role,
          action: isOverride ? 'POD_OTP_OVERRIDE' : 'DELIVERY_COMPLETED',
          resourceType: 'Delivery',
          resourceId: delivery.id,
          metadata: {
            overrideReason: isOverride ? input.overrideReason : null,
            dropoffDistanceMeters,
            hasPhoto: Boolean(updatedProof?.photoUrl),
            hasSignature: Boolean(updatedProof?.signatureUrl),
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          requestId: meta.requestId,
        },
        session
      );

      return {
        delivery: toDeliveryDto(updatedDelivery),
        proof: toDeliveryProofSummaryDto(updatedProof ?? proof),
      };
    });

    this.realtime.emitDeliveryStatusUpdated({
      organizationId: delivery.organizationId,
      hubId: delivery.hubId,
      deliveryId: delivery.id,
      trackingToken: delivery.trackingToken,
      from: delivery.deliveryStatus,
      to: DELIVERY_STATUSES.DELIVERED,
      assignedDriverId: delivery.assignedDriverId,
      timestamp: now.toISOString(),
    });

    return result;
  }

  public async failDelivery(
    tenant: TenantContext,
    actorUser: UserRecord,
    deliveryId: string,
    input: FailDeliveryInput,
    meta: RequestMeta,
    now = new Date()
  ): Promise<{ delivery: DeliveryDto; proof: DeliveryProofSummaryDto }> {
    const delivery = await this.getAuthorizedDelivery(
      tenant,
      actorUser,
      deliveryId,
      { requireAssignedDriverOrOps: true }
    );
    if (!FAILURE_ELIGIBLE_STATUSES.has(delivery.deliveryStatus)) {
      throw new AppError({
        code: ERROR_CODES.INVALID_STATE_TRANSITION,
        message: `Cannot mark delivery FAILED from status "${delivery.deliveryStatus}"`,
      });
    }

    const proof = await this.ensureOtpGenerated(delivery, { now });
    const dropoffDistanceMeters = input.location
      ? Math.round(
          haversineDistanceKm(
            input.location.coordinates,
            delivery.dropoff.location.coordinates
          ) * 1000
        )
      : null;

    const result = await this.repos.runInTransaction(async (session) => {
      const updatedProof = await this.repos.proofs.updateByDeliveryId(
        delivery.organizationId,
        delivery.id,
        {
          failureReason: input.failureReason,
          notes: input.notes?.trim() ?? null,
          otpCiphertext: null,
          ...(input.location ? { verifiedLocation: input.location } : {}),
          ...(dropoffDistanceMeters !== null ? { dropoffDistanceMeters } : {}),
        },
        session
      );

      const updatedDelivery = await this.repos.deliveries.transitionStatus({
        organizationId: delivery.organizationId,
        deliveryId: delivery.id,
        expectedCurrentStatus: delivery.deliveryStatus,
        toStatus: DELIVERY_STATUSES.FAILED,
        historyEntry: {
          from: delivery.deliveryStatus,
          to: DELIVERY_STATUSES.FAILED,
          actorId: actorUser.id,
          actorRole: tenant.role,
          reason: `${input.failureReason}${input.notes ? `: ${input.notes.trim()}` : ''}`,
          timestamp: now,
        },
        session,
      });
      if (!updatedDelivery) {
        throw new AppError({
          code: ERROR_CODES.INVALID_STATE_TRANSITION,
          message: 'Delivery state changed concurrently; please retry',
        });
      }

      if (delivery.assignedDriverId) {
        await this.repos.drivers.adjustCounters(
          delivery.organizationId,
          delivery.assignedDriverId,
          { activeDeliveryDelta: -1 },
          session
        );
      }

      const activeAssignment =
        await this.repos.assignments.findActiveAcceptedByDelivery(
          delivery.organizationId,
          delivery.id,
          session
        );
      if (activeAssignment) {
        await this.repos.assignments.transitionStatus({
          organizationId: delivery.organizationId,
          assignmentId: activeAssignment.id,
          expectedStatus: ASSIGNMENT_STATUSES.ACCEPTED,
          toStatus: ASSIGNMENT_STATUSES.CANCELLED,
          respondedAt: now,
          rejectionReason: input.failureReason,
          session,
        });
      }

      await this.repos.outboxEvents.append(
        {
          organizationId: delivery.organizationId,
          eventType: 'delivery.failed',
          aggregateType: 'Delivery',
          aggregateId: updatedDelivery.id,
          payload: {
            deliveryId: updatedDelivery.id,
            failureReason: input.failureReason,
            notes: input.notes ?? null,
          },
        },
        session
      );

      await this.repos.auditLogs.append(
        {
          actorUserId: actorUser.id,
          organizationId: delivery.organizationId,
          actorRole: tenant.role,
          action: 'DELIVERY_FAILED',
          resourceType: 'Delivery',
          resourceId: delivery.id,
          metadata: {
            failureReason: input.failureReason,
            notes: input.notes ?? null,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          requestId: meta.requestId,
        },
        session
      );

      return {
        delivery: toDeliveryDto(updatedDelivery),
        proof: toDeliveryProofSummaryDto(updatedProof ?? proof),
      };
    });

    this.realtime.emitDeliveryStatusUpdated({
      organizationId: delivery.organizationId,
      hubId: delivery.hubId,
      deliveryId: delivery.id,
      trackingToken: delivery.trackingToken,
      from: delivery.deliveryStatus,
      to: DELIVERY_STATUSES.FAILED,
      assignedDriverId: delivery.assignedDriverId,
      timestamp: now.toISOString(),
    });

    return result;
  }

  /**
   * Independent Payment Settlement (COD cash collection / refund).
   * Never implicitly coupled to DELIVERED status transition.
   */
  public async settlePayment(
    tenant: TenantContext,
    actorUser: UserRecord,
    deliveryId: string,
    input: SettlePaymentInput,
    meta: RequestMeta
  ): Promise<DeliveryDto> {
    const delivery = await this.getAuthorizedDelivery(
      tenant,
      actorUser,
      deliveryId,
      { requireAssignedDriverOrOps: true }
    );

    // Drivers may only confirm cash collection (PAID) for COD orders assigned to them
    if (
      tenant.role === TENANT_ROLES.DELIVERY_PARTNER &&
      (delivery.paymentMethod !== 'COD' ||
        input.paymentStatus !== PAYMENT_STATUSES.PAID)
    ) {
      throw new AppError({
        code: ERROR_CODES.FORBIDDEN_INSUFFICIENT_PERMISSION,
        message: 'Delivery partners can only settle COD orders as PAID',
      });
    }

    assertPaymentTransition(delivery.paymentStatus, input.paymentStatus);

    const updated = await this.repos.runInTransaction(async (session) => {
      const next = await this.repos.deliveries.updatePaymentStatus({
        organizationId: delivery.organizationId,
        deliveryId: delivery.id,
        expectedPaymentStatus: delivery.paymentStatus,
        toPaymentStatus: input.paymentStatus,
        session,
      });
      if (!next) {
        throw new AppError({
          code: ERROR_CODES.INVALID_STATE_TRANSITION,
          message: 'Payment status changed concurrently; please retry',
        });
      }

      await this.repos.outboxEvents.append(
        {
          organizationId: delivery.organizationId,
          eventType: 'delivery.payment_updated',
          aggregateType: 'Delivery',
          aggregateId: next.id,
          payload: {
            deliveryId: next.id,
            fromPaymentStatus: delivery.paymentStatus,
            toPaymentStatus: next.paymentStatus,
            paymentMethod: next.paymentMethod,
            reference: input.reference ?? null,
          },
        },
        session
      );

      await this.repos.auditLogs.append(
        {
          actorUserId: actorUser.id,
          organizationId: delivery.organizationId,
          actorRole: tenant.role,
          action: 'PAYMENT_STATUS_UPDATED',
          resourceType: 'Delivery',
          resourceId: delivery.id,
          metadata: {
            from: delivery.paymentStatus,
            to: input.paymentStatus,
            method: delivery.paymentMethod,
            reference: input.reference ?? null,
            notes: input.notes ?? null,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          requestId: meta.requestId,
        },
        session
      );

      return next;
    });

    return toDeliveryDto(updated);
  }
}
