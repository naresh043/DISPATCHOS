import { Types } from 'mongoose';
import {
  asSession,
  isValidObjectId,
} from '../../core/db/repositories/mongooseHelpers.js';
import type {
  DeliveryProofRecord,
  DeliveryProofRepository,
} from '../../core/db/repositories/types.js';
import {
  DeliveryProofModel,
  type DeliveryProofDocument,
} from './DeliveryProof.model.js';

function mapProof(doc: DeliveryProofDocument): DeliveryProofRecord {
  return {
    id: doc._id.toString(),
    organizationId: doc.organizationId.toString(),
    deliveryId: doc.deliveryId.toString(),
    driverId: doc.driverId.toString(),
    otpHash: doc.otpHash ?? '',
    otpSalt: doc.otpSalt ?? '',
    otpCiphertext: doc.otpCiphertext ?? null,
    otpExpiresAt: doc.otpExpiresAt,
    otpAttempts: doc.otpAttempts,
    otpVerifiedAt: doc.otpVerifiedAt,
    isOverridden: doc.isOverridden,
    overrideByUserId: doc.overrideByUserId
      ? doc.overrideByUserId.toString()
      : null,
    overrideReason: doc.overrideReason,
    photoUrl: doc.photoUrl,
    photoKey: doc.photoKey ?? null,
    photoMimeType: doc.photoMimeType ?? null,
    signatureUrl: doc.signatureUrl,
    signatureKey: doc.signatureKey ?? null,
    signatureMimeType: doc.signatureMimeType ?? null,
    verifiedLocation: doc.verifiedLocation
      ? {
          type: 'Point',
          coordinates: [
            doc.verifiedLocation.coordinates[0],
            doc.verifiedLocation.coordinates[1],
          ],
        }
      : null,
    dropoffDistanceMeters: doc.dropoffDistanceMeters,
    failureReason: doc.failureReason,
    notes: doc.notes,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

const SENSITIVE_SELECT =
  '+otpHash +otpSalt +otpCiphertext +photoKey +signatureKey';

export function createDeliveryProofRepository(): DeliveryProofRepository {
  return {
    async findByDeliveryId(organizationId, deliveryId, opts) {
      if (!isValidObjectId(organizationId) || !isValidObjectId(deliveryId)) {
        return null;
      }
      const query = DeliveryProofModel.findOne({
        organizationId: new Types.ObjectId(organizationId),
        deliveryId: new Types.ObjectId(deliveryId),
      }).session(asSession(opts?.session) ?? null);
      if (opts?.includeSecrets) query.select(SENSITIVE_SELECT);
      const doc = await query.exec();
      return doc ? mapProof(doc) : null;
    },

    async upsertForDelivery(data, session) {
      const existing = await DeliveryProofModel.findOne({
        deliveryId: new Types.ObjectId(data.deliveryId),
      })
        .select(SENSITIVE_SELECT)
        .session(asSession(session) ?? null)
        .exec();
      if (existing) return mapProof(existing);

      const [doc] = await DeliveryProofModel.create(
        [
          {
            ...data,
            organizationId: new Types.ObjectId(data.organizationId),
            deliveryId: new Types.ObjectId(data.deliveryId),
            driverId: new Types.ObjectId(data.driverId),
            overrideByUserId: data.overrideByUserId
              ? new Types.ObjectId(data.overrideByUserId)
              : null,
          },
        ],
        { session: asSession(session) }
      );
      if (!doc) throw new Error('Failed to create delivery proof');
      return mapProof(doc);
    },

    async updateByDeliveryId(organizationId, deliveryId, patch, session) {
      if (!isValidObjectId(organizationId) || !isValidObjectId(deliveryId)) {
        return null;
      }
      const setFields: Record<string, unknown> = { ...patch };
      if (patch.overrideByUserId !== undefined) {
        setFields['overrideByUserId'] = patch.overrideByUserId
          ? new Types.ObjectId(patch.overrideByUserId)
          : null;
      }
      const doc = await DeliveryProofModel.findOneAndUpdate(
        {
          organizationId: new Types.ObjectId(organizationId),
          deliveryId: new Types.ObjectId(deliveryId),
        },
        { $set: setFields },
        { new: true, session: asSession(session) }
      )
        .select(SENSITIVE_SELECT)
        .exec();
      return doc ? mapProof(doc) : null;
    },

    async incrementOtpAttempts(organizationId, deliveryId, session) {
      if (!isValidObjectId(organizationId) || !isValidObjectId(deliveryId)) {
        return null;
      }
      const doc = await DeliveryProofModel.findOneAndUpdate(
        {
          organizationId: new Types.ObjectId(organizationId),
          deliveryId: new Types.ObjectId(deliveryId),
        },
        { $inc: { otpAttempts: 1 } },
        { new: true, session: asSession(session) }
      )
        .select(SENSITIVE_SELECT)
        .exec();
      return doc ? mapProof(doc) : null;
    },
  };
}
