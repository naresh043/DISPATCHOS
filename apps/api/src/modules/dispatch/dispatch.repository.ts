import { Types } from 'mongoose';
import {
  asSession,
  isValidObjectId,
} from '../../core/db/repositories/mongooseHelpers.js';
import type {
  DeliveryAssignmentRecord,
  DeliveryAssignmentRepository,
} from '../../core/db/repositories/types.js';
import {
  DeliveryAssignmentModel,
  type DeliveryAssignmentDocument,
} from './DeliveryAssignment.model.js';

function mapAssignment(
  doc: DeliveryAssignmentDocument
): DeliveryAssignmentRecord {
  return {
    id: doc._id.toString(),
    organizationId: doc.organizationId.toString(),
    deliveryId: doc.deliveryId.toString(),
    driverId: doc.driverId.toString(),
    assignedBy: doc.assignedBy,
    assignedByUserId: doc.assignedByUserId
      ? doc.assignedByUserId.toString()
      : null,
    scoreBreakdown: doc.scoreBreakdown
      ? {
          proximity: doc.scoreBreakdown.proximity,
          workload: doc.scoreBreakdown.workload,
          capacity: doc.scoreBreakdown.capacity,
          zone: doc.scoreBreakdown.zone,
          reliability: doc.scoreBreakdown.reliability,
          total: doc.scoreBreakdown.total,
        }
      : null,
    status: doc.status,
    attemptNumber: doc.attemptNumber,
    offeredAt: doc.offeredAt,
    expiresAt: doc.expiresAt,
    respondedAt: doc.respondedAt,
    rejectionReason: doc.rejectionReason,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export function createDispatchRepository(): DeliveryAssignmentRepository {
  return {
    async findByOrgAndId(organizationId, assignmentId, session) {
      if (!isValidObjectId(organizationId) || !isValidObjectId(assignmentId)) {
        return null;
      }
      const doc = await DeliveryAssignmentModel.findOne({
        _id: new Types.ObjectId(assignmentId),
        organizationId: new Types.ObjectId(organizationId),
      })
        .session(asSession(session) ?? null)
        .exec();
      return doc ? mapAssignment(doc) : null;
    },
    async findActiveOfferedByDelivery(organizationId, deliveryId, session) {
      if (!isValidObjectId(organizationId) || !isValidObjectId(deliveryId)) {
        return null;
      }
      const doc = await DeliveryAssignmentModel.findOne({
        organizationId: new Types.ObjectId(organizationId),
        deliveryId: new Types.ObjectId(deliveryId),
        status: 'OFFERED',
      })
        .session(asSession(session) ?? null)
        .exec();
      return doc ? mapAssignment(doc) : null;
    },
    async findActiveAcceptedByDelivery(organizationId, deliveryId, session) {
      if (!isValidObjectId(organizationId) || !isValidObjectId(deliveryId)) {
        return null;
      }
      const doc = await DeliveryAssignmentModel.findOne({
        organizationId: new Types.ObjectId(organizationId),
        deliveryId: new Types.ObjectId(deliveryId),
        status: 'ACCEPTED',
      })
        .session(asSession(session) ?? null)
        .exec();
      return doc ? mapAssignment(doc) : null;
    },
    async findExpiredOffered(now, limit = 50) {
      const docs = await DeliveryAssignmentModel.find({
        status: 'OFFERED',
        expiresAt: { $lte: now },
      })
        .sort({ expiresAt: 1 })
        .limit(limit)
        .exec();
      return docs.map(mapAssignment);
    },
    async listByDelivery(organizationId, deliveryId) {
      if (!isValidObjectId(organizationId) || !isValidObjectId(deliveryId)) {
        return [];
      }
      const docs = await DeliveryAssignmentModel.find({
        organizationId: new Types.ObjectId(organizationId),
        deliveryId: new Types.ObjectId(deliveryId),
      })
        .sort({ attemptNumber: 1, createdAt: 1 })
        .exec();
      return docs.map(mapAssignment);
    },
    async listByDriver(organizationId, driverId, statuses) {
      if (!isValidObjectId(organizationId) || !isValidObjectId(driverId)) {
        return [];
      }
      const filter: Record<string, unknown> = {
        organizationId: new Types.ObjectId(organizationId),
        driverId: new Types.ObjectId(driverId),
      };
      if (statuses && statuses.length > 0) {
        filter['status'] = { $in: statuses };
      }
      const docs = await DeliveryAssignmentModel.find(filter)
        .sort({ createdAt: -1 })
        .limit(50)
        .exec();
      return docs.map(mapAssignment);
    },
    async listOfferedByOrganization(organizationId) {
      if (!isValidObjectId(organizationId)) return [];
      const docs = await DeliveryAssignmentModel.find({
        organizationId: new Types.ObjectId(organizationId),
        status: 'OFFERED',
      })
        .sort({ expiresAt: 1 })
        .exec();
      return docs.map(mapAssignment);
    },
    async create(data, session) {
      const [doc] = await DeliveryAssignmentModel.create(
        [
          {
            ...data,
            organizationId: new Types.ObjectId(data.organizationId),
            deliveryId: new Types.ObjectId(data.deliveryId),
            driverId: new Types.ObjectId(data.driverId),
            assignedByUserId: data.assignedByUserId
              ? new Types.ObjectId(data.assignedByUserId)
              : null,
          },
        ],
        { session: asSession(session) }
      );
      if (!doc) throw new Error('Failed to create delivery assignment');
      return mapAssignment(doc);
    },
    async transitionStatus({
      organizationId,
      assignmentId,
      expectedStatus,
      toStatus,
      respondedAt,
      rejectionReason,
      session,
    }) {
      if (!isValidObjectId(organizationId) || !isValidObjectId(assignmentId)) {
        return null;
      }
      const setFields: Record<string, unknown> = { status: toStatus };
      if (respondedAt !== undefined) setFields['respondedAt'] = respondedAt;
      if (rejectionReason !== undefined) {
        setFields['rejectionReason'] = rejectionReason;
      }
      const doc = await DeliveryAssignmentModel.findOneAndUpdate(
        {
          _id: new Types.ObjectId(assignmentId),
          organizationId: new Types.ObjectId(organizationId),
          status: expectedStatus,
        },
        { $set: setFields },
        { new: true, session: asSession(session) }
      ).exec();
      return doc ? mapAssignment(doc) : null;
    },
  };
}
