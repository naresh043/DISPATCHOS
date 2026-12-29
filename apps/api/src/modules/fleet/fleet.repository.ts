import { Types } from 'mongoose';
import {
  asSession,
  isValidObjectId,
} from '../../core/db/repositories/mongooseHelpers.js';
import type {
  DeliveryZoneRecord,
  DeliveryZoneRepository,
  DriverRecord,
  DriverRepository,
  HubRecord,
  HubRepository,
  VehicleRecord,
  VehicleRepository,
} from '../../core/db/repositories/types.js';
import {
  DeliveryZoneModel,
  type DeliveryZoneDocument,
} from './DeliveryZone.model.js';
import { DriverModel, type DriverDocument } from './Driver.model.js';
import { HubModel, type HubDocument } from './Hub.model.js';
import { VehicleModel, type VehicleDocument } from './Vehicle.model.js';

function mapHub(doc: HubDocument): HubRecord {
  return {
    id: doc._id.toString(),
    organizationId: doc.organizationId.toString(),
    name: doc.name,
    code: doc.code,
    address: doc.address,
    location: {
      type: 'Point',
      coordinates: [doc.location.coordinates[0], doc.location.coordinates[1]],
    },
    serviceRadiusKm: doc.serviceRadiusKm,
    isActive: doc.isActive,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function mapZone(doc: DeliveryZoneDocument): DeliveryZoneRecord {
  return {
    id: doc._id.toString(),
    organizationId: doc.organizationId.toString(),
    hubId: doc.hubId.toString(),
    name: doc.name,
    geometry: {
      type: 'Polygon',
      coordinates: doc.geometry.coordinates.map((ring) =>
        ring.map(([lng, lat]) => [lng, lat] as [number, number])
      ),
    },
    baseFeeMinor: doc.baseFeeMinor,
    perKmFeeMinor: doc.perKmFeeMinor,
    slaMinutes: doc.slaMinutes,
    isActive: doc.isActive,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function mapVehicle(doc: VehicleDocument): VehicleRecord {
  return {
    id: doc._id.toString(),
    organizationId: doc.organizationId.toString(),
    plateNumber: doc.plateNumber,
    type: doc.type,
    maxWeightKg: doc.maxWeightKg,
    maxVolumeLiters: doc.maxVolumeLiters,
    status: doc.status,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function mapDriver(doc: DriverDocument): DriverRecord {
  return {
    id: doc._id.toString(),
    organizationId: doc.organizationId.toString(),
    userId: doc.userId.toString(),
    hubId: doc.hubId.toString(),
    vehicleId: doc.vehicleId ? doc.vehicleId.toString() : null,
    isVerified: doc.isVerified,
    availabilityStatus: doc.availabilityStatus,
    currentLocation: {
      type: 'Point',
      coordinates: [
        doc.currentLocation.coordinates[0],
        doc.currentLocation.coordinates[1],
      ],
    },
    lastLocationAt: doc.lastLocationAt,
    activeDeliveryCount: doc.activeDeliveryCount,
    pendingOfferCount: doc.pendingOfferCount,
    maxConcurrentDeliveries: doc.maxConcurrentDeliveries,
    reliabilityScore: doc.reliabilityScore,
    totalDeliveries: doc.totalDeliveries,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export function createFleetRepositories(): {
  hubs: HubRepository;
  zones: DeliveryZoneRepository;
  vehicles: VehicleRepository;
  drivers: DriverRepository;
} {
  return {
    hubs: {
      async findByOrgAndId(organizationId, hubId, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(hubId)) {
          return null;
        }
        const doc = await HubModel.findOne({
          _id: new Types.ObjectId(hubId),
          organizationId: new Types.ObjectId(organizationId),
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapHub(doc) : null;
      },
      async findByOrgAndCode(organizationId, code, session) {
        if (!isValidObjectId(organizationId)) return null;
        const doc = await HubModel.findOne({
          organizationId: new Types.ObjectId(organizationId),
          code: code.trim().toUpperCase(),
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapHub(doc) : null;
      },
      async create(data, session) {
        const [doc] = await HubModel.create(
          [
            {
              ...data,
              organizationId: new Types.ObjectId(data.organizationId),
              code: data.code.trim().toUpperCase(),
            },
          ],
          { session: asSession(session) }
        );
        if (!doc) throw new Error('Failed to create hub');
        return mapHub(doc);
      },
      async updateByOrgAndId(organizationId, hubId, patch, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(hubId)) {
          return null;
        }
        const doc = await HubModel.findOneAndUpdate(
          {
            _id: new Types.ObjectId(hubId),
            organizationId: new Types.ObjectId(organizationId),
          },
          { $set: patch },
          { new: true, session: asSession(session) }
        ).exec();
        return doc ? mapHub(doc) : null;
      },
      async listByOrganization({
        organizationId,
        page,
        limit,
        allowedHubIds,
        isActive,
        search,
      }) {
        if (!isValidObjectId(organizationId)) return { items: [], total: 0 };
        const filter: Record<string, unknown> = {
          organizationId: new Types.ObjectId(organizationId),
        };
        if (allowedHubIds) {
          filter['_id'] = {
            $in: allowedHubIds
              .filter(isValidObjectId)
              .map((id) => new Types.ObjectId(id)),
          };
        }
        if (typeof isActive === 'boolean') filter['isActive'] = isActive;
        if (search?.trim()) {
          const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          filter['$or'] = [
            { name: { $regex: escaped, $options: 'i' } },
            { code: { $regex: escaped, $options: 'i' } },
            { address: { $regex: escaped, $options: 'i' } },
          ];
        }
        const [docs, total] = await Promise.all([
          HubModel.find(filter)
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .exec(),
          HubModel.countDocuments(filter).exec(),
        ]);
        return { items: docs.map(mapHub), total };
      },
    },

    zones: {
      async findByOrgAndId(organizationId, zoneId, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(zoneId)) {
          return null;
        }
        const doc = await DeliveryZoneModel.findOne({
          _id: new Types.ObjectId(zoneId),
          organizationId: new Types.ObjectId(organizationId),
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapZone(doc) : null;
      },
      async create(data, session) {
        const [doc] = await DeliveryZoneModel.create(
          [
            {
              ...data,
              organizationId: new Types.ObjectId(data.organizationId),
              hubId: new Types.ObjectId(data.hubId),
            },
          ],
          { session: asSession(session) }
        );
        if (!doc) throw new Error('Failed to create delivery zone');
        return mapZone(doc);
      },
      async updateByOrgAndId(organizationId, zoneId, patch, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(zoneId)) {
          return null;
        }
        const updateSet: Record<string, unknown> = { ...patch };
        if (patch.hubId) {
          updateSet['hubId'] = new Types.ObjectId(patch.hubId);
        }
        const doc = await DeliveryZoneModel.findOneAndUpdate(
          {
            _id: new Types.ObjectId(zoneId),
            organizationId: new Types.ObjectId(organizationId),
          },
          { $set: updateSet },
          { new: true, session: asSession(session) }
        ).exec();
        return doc ? mapZone(doc) : null;
      },
      async listByOrganization({
        organizationId,
        page,
        limit,
        allowedHubIds,
        hubId,
        isActive,
      }) {
        if (!isValidObjectId(organizationId)) return { items: [], total: 0 };
        const filter: Record<string, unknown> = {
          organizationId: new Types.ObjectId(organizationId),
        };
        if (hubId && isValidObjectId(hubId)) {
          filter['hubId'] = new Types.ObjectId(hubId);
        } else if (allowedHubIds) {
          filter['hubId'] = {
            $in: allowedHubIds
              .filter(isValidObjectId)
              .map((id) => new Types.ObjectId(id)),
          };
        }
        if (typeof isActive === 'boolean') filter['isActive'] = isActive;

        const [docs, total] = await Promise.all([
          DeliveryZoneModel.find(filter)
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .exec(),
          DeliveryZoneModel.countDocuments(filter).exec(),
        ]);
        return { items: docs.map(mapZone), total };
      },
      async findContainingPoint(organizationId, point) {
        if (!isValidObjectId(organizationId)) return null;
        const doc = await DeliveryZoneModel.findOne({
          organizationId: new Types.ObjectId(organizationId),
          isActive: true,
          geometry: {
            $geoIntersects: {
              $geometry: {
                type: 'Point',
                coordinates: point,
              },
            },
          },
        })
          .sort({ slaMinutes: 1, createdAt: 1 })
          .exec();
        return doc ? mapZone(doc) : null;
      },
    },

    vehicles: {
      async findByOrgAndId(organizationId, vehicleId, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(vehicleId)) {
          return null;
        }
        const doc = await VehicleModel.findOne({
          _id: new Types.ObjectId(vehicleId),
          organizationId: new Types.ObjectId(organizationId),
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapVehicle(doc) : null;
      },
      async findByOrgAndPlate(organizationId, plateNumber, session) {
        if (!isValidObjectId(organizationId)) return null;
        const doc = await VehicleModel.findOne({
          organizationId: new Types.ObjectId(organizationId),
          plateNumber: plateNumber.trim().toUpperCase(),
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapVehicle(doc) : null;
      },
      async create(data, session) {
        const [doc] = await VehicleModel.create(
          [
            {
              ...data,
              organizationId: new Types.ObjectId(data.organizationId),
              plateNumber: data.plateNumber.trim().toUpperCase(),
            },
          ],
          { session: asSession(session) }
        );
        if (!doc) throw new Error('Failed to create vehicle');
        return mapVehicle(doc);
      },
      async updateByOrgAndId(organizationId, vehicleId, patch, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(vehicleId)) {
          return null;
        }
        const doc = await VehicleModel.findOneAndUpdate(
          {
            _id: new Types.ObjectId(vehicleId),
            organizationId: new Types.ObjectId(organizationId),
          },
          { $set: patch },
          { new: true, session: asSession(session) }
        ).exec();
        return doc ? mapVehicle(doc) : null;
      },
      async listByOrganization({ organizationId, page, limit, status, type }) {
        if (!isValidObjectId(organizationId)) return { items: [], total: 0 };
        const filter: Record<string, unknown> = {
          organizationId: new Types.ObjectId(organizationId),
        };
        if (status) filter['status'] = status;
        if (type) filter['type'] = type;
        const [docs, total] = await Promise.all([
          VehicleModel.find(filter)
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .exec(),
          VehicleModel.countDocuments(filter).exec(),
        ]);
        return { items: docs.map(mapVehicle), total };
      },
    },

    drivers: {
      async findByOrgAndId(organizationId, driverId, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(driverId)) {
          return null;
        }
        const doc = await DriverModel.findOne({
          _id: new Types.ObjectId(driverId),
          organizationId: new Types.ObjectId(organizationId),
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapDriver(doc) : null;
      },
      async findByOrgAndUser(organizationId, userId, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(userId)) {
          return null;
        }
        const doc = await DriverModel.findOne({
          organizationId: new Types.ObjectId(organizationId),
          userId: new Types.ObjectId(userId),
        })
          .session(asSession(session) ?? null)
          .exec();
        return doc ? mapDriver(doc) : null;
      },
      async create(data, session) {
        const [doc] = await DriverModel.create(
          [
            {
              ...data,
              organizationId: new Types.ObjectId(data.organizationId),
              userId: new Types.ObjectId(data.userId),
              hubId: new Types.ObjectId(data.hubId),
              vehicleId: data.vehicleId
                ? new Types.ObjectId(data.vehicleId)
                : null,
            },
          ],
          { session: asSession(session) }
        );
        if (!doc) throw new Error('Failed to create driver');
        return mapDriver(doc);
      },
      async updateByOrgAndId(organizationId, driverId, patch, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(driverId)) {
          return null;
        }
        const updateSet: Record<string, unknown> = { ...patch };
        if (patch.hubId !== undefined) {
          updateSet['hubId'] = new Types.ObjectId(patch.hubId);
        }
        if (patch.vehicleId !== undefined) {
          updateSet['vehicleId'] = patch.vehicleId
            ? new Types.ObjectId(patch.vehicleId)
            : null;
        }
        const doc = await DriverModel.findOneAndUpdate(
          {
            _id: new Types.ObjectId(driverId),
            organizationId: new Types.ObjectId(organizationId),
          },
          { $set: updateSet },
          { new: true, session: asSession(session) }
        ).exec();
        return doc ? mapDriver(doc) : null;
      },
      async adjustCounters(organizationId, driverId, delta, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(driverId)) {
          return null;
        }
        const incFields: Record<string, number> = {};
        if (delta.pendingOfferDelta) {
          incFields['pendingOfferCount'] = delta.pendingOfferDelta;
        }
        if (delta.activeDeliveryDelta) {
          incFields['activeDeliveryCount'] = delta.activeDeliveryDelta;
        }
        if (delta.totalDeliveriesDelta) {
          incFields['totalDeliveries'] = delta.totalDeliveriesDelta;
        }
        if (Object.keys(incFields).length === 0) {
          const doc = await DriverModel.findOne({
            _id: new Types.ObjectId(driverId),
            organizationId: new Types.ObjectId(organizationId),
          })
            .session(asSession(session) ?? null)
            .exec();
          return doc ? mapDriver(doc) : null;
        }
        const doc = await DriverModel.findOneAndUpdate(
          {
            _id: new Types.ObjectId(driverId),
            organizationId: new Types.ObjectId(organizationId),
          },
          { $inc: incFields },
          { new: true, session: asSession(session) }
        ).exec();
        if (doc && (doc.pendingOfferCount < 0 || doc.activeDeliveryCount < 0)) {
          await DriverModel.updateOne(
            { _id: doc._id },
            {
              $set: {
                pendingOfferCount: Math.max(0, doc.pendingOfferCount),
                activeDeliveryCount: Math.max(0, doc.activeDeliveryCount),
              },
            },
            { session: asSession(session) }
          ).exec();
          doc.pendingOfferCount = Math.max(0, doc.pendingOfferCount);
          doc.activeDeliveryCount = Math.max(0, doc.activeDeliveryCount);
        }
        return doc ? mapDriver(doc) : null;
      },
      async listByOrganization({
        organizationId,
        page,
        limit,
        allowedHubIds,
        hubId,
        availabilityStatus,
        isVerified,
      }) {
        if (!isValidObjectId(organizationId)) return { items: [], total: 0 };
        const filter: Record<string, unknown> = {
          organizationId: new Types.ObjectId(organizationId),
        };
        if (hubId && isValidObjectId(hubId)) {
          filter['hubId'] = new Types.ObjectId(hubId);
        } else if (allowedHubIds) {
          filter['hubId'] = {
            $in: allowedHubIds
              .filter(isValidObjectId)
              .map((id) => new Types.ObjectId(id)),
          };
        }
        if (availabilityStatus) filter['availabilityStatus'] = availabilityStatus;
        if (typeof isVerified === 'boolean') filter['isVerified'] = isVerified;

        const [docs, total] = await Promise.all([
          DriverModel.find(filter)
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .exec(),
          DriverModel.countDocuments(filter).exec(),
        ]);
        return { items: docs.map(mapDriver), total };
      },
      async deleteByOrgAndId(organizationId, driverId, session) {
        if (!isValidObjectId(organizationId) || !isValidObjectId(driverId)) {
          return false;
        }
        const res = await DriverModel.deleteOne(
          {
            _id: new Types.ObjectId(driverId),
            organizationId: new Types.ObjectId(organizationId),
          },
          { session: asSession(session) }
        ).exec();
        return res.deletedCount > 0;
      },
    },
  };
}
