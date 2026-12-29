import { Types } from 'mongoose';
import {
  asSession,
  isValidObjectId,
} from '../../core/db/repositories/mongooseHelpers.js';
import type {
  DeliveryRecord,
  DeliveryRepository,
} from '../../core/db/repositories/types.js';
import { DeliveryModel, type DeliveryDocument } from './Delivery.model.js';

function mapDelivery(doc: DeliveryDocument): DeliveryRecord {
  return {
    id: doc._id.toString(),
    organizationId: doc.organizationId.toString(),
    hubId: doc.hubId.toString(),
    zoneId: doc.zoneId ? doc.zoneId.toString() : null,
    customerId: doc.customerId ? doc.customerId.toString() : null,
    intakeChannel: doc.intakeChannel,
    trackingToken: doc.trackingToken,
    externalReferenceId: doc.externalReferenceId,
    pickup: {
      address: doc.pickup.address,
      contactName: doc.pickup.contactName,
      contactPhone: doc.pickup.contactPhone,
      contactEmail: doc.pickup.contactEmail ?? null,
      location: {
        type: 'Point',
        coordinates: [
          doc.pickup.location.coordinates[0],
          doc.pickup.location.coordinates[1],
        ],
      },
    },
    dropoff: {
      address: doc.dropoff.address,
      contactName: doc.dropoff.contactName,
      contactPhone: doc.dropoff.contactPhone,
      contactEmail: doc.dropoff.contactEmail ?? null,
      location: {
        type: 'Point',
        coordinates: [
          doc.dropoff.location.coordinates[0],
          doc.dropoff.location.coordinates[1],
        ],
      },
    },
    package: {
      description: doc.package.description,
      weightKg: doc.package.weightKg,
      priority: doc.package.priority,
    },
    pricing: {
      baseMinor: doc.pricing.baseMinor,
      distanceMinor: doc.pricing.distanceMinor,
      totalMinor: doc.pricing.totalMinor,
      currency: doc.pricing.currency,
      distanceKm: doc.pricing.distanceKm,
      estimatedMinutes: doc.pricing.estimatedMinutes,
    },
    paymentMethod: doc.paymentMethod,
    paymentStatus: doc.paymentStatus,
    deliveryStatus: doc.deliveryStatus,
    assignedDriverId: doc.assignedDriverId
      ? doc.assignedDriverId.toString()
      : null,
    slaDeadlineAt: doc.slaDeadlineAt,
    deliveredAt: doc.deliveredAt,
    statusHistory: doc.statusHistory.map((h) => ({
      from: h.from,
      to: h.to,
      actorId: h.actorId ? h.actorId.toString() : null,
      actorRole: h.actorRole,
      reason: h.reason ?? null,
      timestamp: h.timestamp,
    })),
    rating: doc.rating
      ? {
          score: doc.rating.score,
          comment: doc.rating.comment,
          ratedAt: doc.rating.ratedAt,
        }
      : null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export function createDeliveryRepository(): DeliveryRepository {
  return {
    async findByOrgAndId(organizationId, deliveryId, session) {
      if (!isValidObjectId(organizationId) || !isValidObjectId(deliveryId)) {
        return null;
      }
      const doc = await DeliveryModel.findOne({
        _id: new Types.ObjectId(deliveryId),
        organizationId: new Types.ObjectId(organizationId),
      })
        .session(asSession(session) ?? null)
        .exec();
      return doc ? mapDelivery(doc) : null;
    },
    async findByCustomerAndId(customerId, deliveryId, session) {
      if (!isValidObjectId(customerId) || !isValidObjectId(deliveryId)) {
        return null;
      }
      const doc = await DeliveryModel.findOne({
        _id: new Types.ObjectId(deliveryId),
        customerId: new Types.ObjectId(customerId),
      })
        .session(asSession(session) ?? null)
        .exec();
      return doc ? mapDelivery(doc) : null;
    },
    async findByTrackingToken(trackingToken) {
      const doc = await DeliveryModel.findOne({ trackingToken }).exec();
      return doc ? mapDelivery(doc) : null;
    },
    async findByOrgAndExternalRef(
      organizationId,
      externalReferenceId,
      session
    ) {
      if (!isValidObjectId(organizationId)) return null;
      const doc = await DeliveryModel.findOne({
        organizationId: new Types.ObjectId(organizationId),
        externalReferenceId,
      })
        .session(asSession(session) ?? null)
        .exec();
      return doc ? mapDelivery(doc) : null;
    },
    async create(data, session) {
      const [doc] = await DeliveryModel.create(
        [
          {
            ...data,
            organizationId: new Types.ObjectId(data.organizationId),
            hubId: new Types.ObjectId(data.hubId),
            zoneId: data.zoneId ? new Types.ObjectId(data.zoneId) : null,
            customerId: data.customerId
              ? new Types.ObjectId(data.customerId)
              : null,
            assignedDriverId: data.assignedDriverId
              ? new Types.ObjectId(data.assignedDriverId)
              : null,
            statusHistory: data.statusHistory.map((h) => ({
              ...h,
              actorId: h.actorId ? new Types.ObjectId(h.actorId) : null,
            })),
          },
        ],
        { session: asSession(session) }
      );
      if (!doc) throw new Error('Failed to create delivery');
      return mapDelivery(doc);
    },
    async transitionStatus({
      organizationId,
      deliveryId,
      expectedCurrentStatus,
      toStatus,
      historyEntry,
      assignedDriverId,
      deliveredAt,
      session,
    }) {
      if (!isValidObjectId(organizationId) || !isValidObjectId(deliveryId)) {
        return null;
      }
      const setFields: Record<string, unknown> = { deliveryStatus: toStatus };
      if (deliveredAt !== undefined) {
        setFields['deliveredAt'] = deliveredAt;
      }
      if (assignedDriverId !== undefined) {
        setFields['assignedDriverId'] = assignedDriverId
          ? new Types.ObjectId(assignedDriverId)
          : null;
      }
      const doc = await DeliveryModel.findOneAndUpdate(
        {
          _id: new Types.ObjectId(deliveryId),
          organizationId: new Types.ObjectId(organizationId),
          deliveryStatus: expectedCurrentStatus,
        },
        {
          $set: setFields,
          $push: {
            statusHistory: {
              ...historyEntry,
              actorId: historyEntry.actorId
                ? new Types.ObjectId(historyEntry.actorId)
                : null,
            },
          },
        },
        { new: true, session: asSession(session) }
      ).exec();
      return doc ? mapDelivery(doc) : null;
    },
    async updatePaymentStatus({
      organizationId,
      deliveryId,
      expectedPaymentStatus,
      toPaymentStatus,
      session,
    }) {
      if (!isValidObjectId(organizationId) || !isValidObjectId(deliveryId)) {
        return null;
      }
      const doc = await DeliveryModel.findOneAndUpdate(
        {
          _id: new Types.ObjectId(deliveryId),
          organizationId: new Types.ObjectId(organizationId),
          paymentStatus: expectedPaymentStatus,
        },
        { $set: { paymentStatus: toPaymentStatus } },
        { new: true, session: asSession(session) }
      ).exec();
      return doc ? mapDelivery(doc) : null;
    },
    async setRating({ customerId, deliveryId, rating, session }) {
      if (!isValidObjectId(customerId) || !isValidObjectId(deliveryId)) {
        return null;
      }
      const doc = await DeliveryModel.findOneAndUpdate(
        {
          _id: new Types.ObjectId(deliveryId),
          customerId: new Types.ObjectId(customerId),
          deliveryStatus: 'DELIVERED',
        },
        { $set: { rating } },
        { new: true, session: asSession(session) }
      ).exec();
      return doc ? mapDelivery(doc) : null;
    },
    async listByScope({
      organizationId,
      allowedHubIds,
      assignedDriverId,
      customerId,
      status,
      paymentStatus,
      hubId,
      driverId,
      search,
      fromDate,
      toDate,
      page,
      limit,
    }) {
      const filter: Record<string, unknown> = {};
      if (organizationId && isValidObjectId(organizationId)) {
        filter['organizationId'] = new Types.ObjectId(organizationId);
      }
      if (hubId && isValidObjectId(hubId)) {
        filter['hubId'] = new Types.ObjectId(hubId);
      } else if (allowedHubIds) {
        filter['hubId'] = {
          $in: allowedHubIds
            .filter(isValidObjectId)
            .map((id) => new Types.ObjectId(id)),
        };
      }
      if (assignedDriverId && isValidObjectId(assignedDriverId)) {
        filter['assignedDriverId'] = new Types.ObjectId(assignedDriverId);
      } else if (driverId && isValidObjectId(driverId)) {
        filter['assignedDriverId'] = new Types.ObjectId(driverId);
      }
      if (customerId && isValidObjectId(customerId)) {
        filter['customerId'] = new Types.ObjectId(customerId);
      }
      if (status) filter['deliveryStatus'] = status;
      if (paymentStatus) filter['paymentStatus'] = paymentStatus;
      if (fromDate || toDate) {
        const range: Record<string, Date> = {};
        if (fromDate) range['$gte'] = fromDate;
        if (toDate) range['$lte'] = toDate;
        filter['createdAt'] = range;
      }
      if (search?.trim()) {
        const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        filter['$or'] = [
          { trackingToken: { $regex: escaped, $options: 'i' } },
          { externalReferenceId: { $regex: escaped, $options: 'i' } },
          { 'pickup.address': { $regex: escaped, $options: 'i' } },
          { 'dropoff.address': { $regex: escaped, $options: 'i' } },
          { 'dropoff.contactName': { $regex: escaped, $options: 'i' } },
        ];
      }
      const [docs, total] = await Promise.all([
        DeliveryModel.find(filter)
          .sort({ createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .exec(),
        DeliveryModel.countDocuments(filter).exec(),
      ]);
      return { items: docs.map(mapDelivery), total };
    },
  };
}
