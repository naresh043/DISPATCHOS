import { Types } from 'mongoose';
import {
  asSession,
  isValidObjectId,
} from '../../core/db/repositories/mongooseHelpers.js';
import type {
  LocationHistoryRecord,
  LocationHistoryRepository,
} from '../../core/db/repositories/types.js';
import {
  LocationHistoryModel,
  type LocationHistoryDocument,
} from './LocationHistory.model.js';

function mapLocationHistory(
  doc: LocationHistoryDocument
): LocationHistoryRecord {
  return {
    id: doc._id.toString(),
    organizationId: doc.organizationId.toString(),
    driverId: doc.driverId.toString(),
    deliveryId: doc.deliveryId ? doc.deliveryId.toString() : null,
    location: {
      type: 'Point',
      coordinates: [doc.location.coordinates[0], doc.location.coordinates[1]],
    },
    heading: doc.heading,
    speedKmh: doc.speedKmh,
    recordedAt: doc.recordedAt,
    expiresAt: doc.expiresAt,
    createdAt: doc.createdAt,
  };
}

export function createTrackingRepository(): LocationHistoryRepository {
  return {
    async append(data, session) {
      const [doc] = await LocationHistoryModel.create(
        [
          {
            ...data,
            organizationId: new Types.ObjectId(data.organizationId),
            driverId: new Types.ObjectId(data.driverId),
            deliveryId: data.deliveryId
              ? new Types.ObjectId(data.deliveryId)
              : null,
          },
        ],
        { session: asSession(session) }
      );
      if (!doc) throw new Error('Failed to persist location history entry');
      return mapLocationHistory(doc);
    },
    async listByDelivery(organizationId, deliveryId, limit = 150) {
      if (!isValidObjectId(organizationId) || !isValidObjectId(deliveryId)) {
        return [];
      }
      const docs = await LocationHistoryModel.find({
        organizationId: new Types.ObjectId(organizationId),
        deliveryId: new Types.ObjectId(deliveryId),
      })
        .sort({ recordedAt: -1 })
        .limit(limit)
        .exec();
      return docs.reverse().map(mapLocationHistory);
    },
    async listRecentByDeliveryPublic(deliveryId, limit = 100) {
      if (!isValidObjectId(deliveryId)) return [];
      const docs = await LocationHistoryModel.find({
        deliveryId: new Types.ObjectId(deliveryId),
      })
        .sort({ recordedAt: -1 })
        .limit(limit)
        .exec();
      return docs.reverse().map(mapLocationHistory);
    },
    async findLatestByDriver(organizationId, driverId) {
      if (!isValidObjectId(organizationId) || !isValidObjectId(driverId)) {
        return null;
      }
      const doc = await LocationHistoryModel.findOne({
        organizationId: new Types.ObjectId(organizationId),
        driverId: new Types.ObjectId(driverId),
      })
        .sort({ recordedAt: -1 })
        .exec();
      return doc ? mapLocationHistory(doc) : null;
    },
  };
}
