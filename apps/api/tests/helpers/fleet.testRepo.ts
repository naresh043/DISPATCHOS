import { isPointInPolygon } from '@dispatchos/shared';
import type {
  DeliveryZoneRecord,
  DeliveryZoneRepository,
  DriverRecord,
  DriverRepository,
  HubRecord,
  HubRepository,
  VehicleRecord,
  VehicleRepository,
} from '../../src/core/db/repositories/types.js';
import { fakeObjectId, type TestStores } from './types.js';

export function createTestFleetRepositories(
  stores: Pick<TestStores, 'hubs' | 'zones' | 'vehicles' | 'drivers'>
): {
  hubs: HubRepository;
  zones: DeliveryZoneRepository;
  vehicles: VehicleRepository;
  drivers: DriverRepository;
} {
  const { hubs, zones, vehicles, drivers } = stores;
  return {
    hubs: {
      async findByOrgAndId(organizationId, hubId) {
        const h = hubs.get(hubId);
        if (!h || h.organizationId !== organizationId) return null;
        return {
          ...h,
          location: { ...h.location, coordinates: [...h.location.coordinates] },
        };
      },
      async findByOrgAndCode(organizationId, code) {
        const norm = code.trim().toUpperCase();
        for (const h of hubs.values()) {
          if (h.organizationId === organizationId && h.code === norm) {
            return {
              ...h,
              location: {
                ...h.location,
                coordinates: [...h.location.coordinates],
              },
            };
          }
        }
        return null;
      },
      async create(data) {
        const now = new Date();
        const record: HubRecord = {
          id: fakeObjectId(),
          ...data,
          code: data.code.trim().toUpperCase(),
          createdAt: now,
          updatedAt: now,
        };
        hubs.set(record.id, record);
        return { ...record };
      },
      async updateByOrgAndId(organizationId, hubId, patch) {
        const h = hubs.get(hubId);
        if (!h || h.organizationId !== organizationId) return null;
        Object.assign(h, patch, { updatedAt: new Date() });
        return { ...h };
      },
      async listByOrganization({
        organizationId,
        page,
        limit,
        allowedHubIds,
        isActive,
        search,
      }) {
        let all = Array.from(hubs.values()).filter(
          (h) => h.organizationId === organizationId
        );
        if (allowedHubIds) all = all.filter((h) => allowedHubIds.includes(h.id));
        if (typeof isActive === 'boolean') {
          all = all.filter((h) => h.isActive === isActive);
        }
        if (search?.trim()) {
          const q = search.trim().toLowerCase();
          all = all.filter(
            (h) =>
              h.name.toLowerCase().includes(q) ||
              h.code.toLowerCase().includes(q) ||
              h.address.toLowerCase().includes(q)
          );
        }
        all.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        const start = (page - 1) * limit;
        return { items: all.slice(start, start + limit), total: all.length };
      },
    },
    zones: {
      async findByOrgAndId(organizationId, zoneId) {
        const z = zones.get(zoneId);
        if (!z || z.organizationId !== organizationId) return null;
        return { ...z };
      },
      async create(data) {
        const now = new Date();
        const record: DeliveryZoneRecord = {
          id: fakeObjectId(),
          ...data,
          createdAt: now,
          updatedAt: now,
        };
        zones.set(record.id, record);
        return { ...record };
      },
      async updateByOrgAndId(organizationId, zoneId, patch) {
        const z = zones.get(zoneId);
        if (!z || z.organizationId !== organizationId) return null;
        Object.assign(z, patch, { updatedAt: new Date() });
        return { ...z };
      },
      async listByOrganization({
        organizationId,
        page,
        limit,
        allowedHubIds,
        hubId,
        isActive,
      }) {
        let all = Array.from(zones.values()).filter(
          (z) => z.organizationId === organizationId
        );
        if (hubId) all = all.filter((z) => z.hubId === hubId);
        else if (allowedHubIds) {
          all = all.filter((z) => allowedHubIds.includes(z.hubId));
        }
        if (typeof isActive === 'boolean') {
          all = all.filter((z) => z.isActive === isActive);
        }
        all.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        const start = (page - 1) * limit;
        return { items: all.slice(start, start + limit), total: all.length };
      },
      async findContainingPoint(organizationId, point) {
        const candidates = Array.from(zones.values())
          .filter(
            (z) =>
              z.organizationId === organizationId &&
              z.isActive &&
              isPointInPolygon(point, z.geometry)
          )
          .sort(
            (a, b) =>
              a.slaMinutes - b.slaMinutes ||
              a.createdAt.getTime() - b.createdAt.getTime()
          );
        return candidates[0] ? { ...candidates[0] } : null;
      },
    },
    vehicles: {
      async findByOrgAndId(organizationId, vehicleId) {
        const v = vehicles.get(vehicleId);
        if (!v || v.organizationId !== organizationId) return null;
        return { ...v };
      },
      async findByOrgAndPlate(organizationId, plateNumber) {
        const norm = plateNumber.trim().toUpperCase();
        for (const v of vehicles.values()) {
          if (v.organizationId === organizationId && v.plateNumber === norm) {
            return { ...v };
          }
        }
        return null;
      },
      async create(data) {
        const now = new Date();
        const record: VehicleRecord = {
          id: fakeObjectId(),
          ...data,
          plateNumber: data.plateNumber.trim().toUpperCase(),
          createdAt: now,
          updatedAt: now,
        };
        vehicles.set(record.id, record);
        return { ...record };
      },
      async updateByOrgAndId(organizationId, vehicleId, patch) {
        const v = vehicles.get(vehicleId);
        if (!v || v.organizationId !== organizationId) return null;
        Object.assign(v, patch, { updatedAt: new Date() });
        return { ...v };
      },
      async listByOrganization({ organizationId, page, limit, status, type }) {
        let all = Array.from(vehicles.values()).filter(
          (v) => v.organizationId === organizationId
        );
        if (status) all = all.filter((v) => v.status === status);
        if (type) all = all.filter((v) => v.type === type);
        all.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        const start = (page - 1) * limit;
        return { items: all.slice(start, start + limit), total: all.length };
      },
    },
    drivers: {
      async findByOrgAndId(organizationId, driverId) {
        const d = drivers.get(driverId);
        if (!d || d.organizationId !== organizationId) return null;
        return { ...d };
      },
      async findByOrgAndUser(organizationId, userId) {
        for (const d of drivers.values()) {
          if (d.organizationId === organizationId && d.userId === userId) {
            return { ...d };
          }
        }
        return null;
      },
      async create(data) {
        const now = new Date();
        const record: DriverRecord = {
          id: fakeObjectId(),
          ...data,
          createdAt: now,
          updatedAt: now,
        };
        drivers.set(record.id, record);
        return { ...record };
      },
      async updateByOrgAndId(organizationId, driverId, patch) {
        const d = drivers.get(driverId);
        if (!d || d.organizationId !== organizationId) return null;
        Object.assign(d, patch, { updatedAt: new Date() });
        return { ...d };
      },
      async adjustCounters(organizationId, driverId, delta) {
        const d = drivers.get(driverId);
        if (!d || d.organizationId !== organizationId) return null;
        if (delta.pendingOfferDelta) {
          d.pendingOfferCount = Math.max(
            0,
            d.pendingOfferCount + delta.pendingOfferDelta
          );
        }
        if (delta.activeDeliveryDelta) {
          d.activeDeliveryCount = Math.max(
            0,
            d.activeDeliveryCount + delta.activeDeliveryDelta
          );
        }
        if (delta.totalDeliveriesDelta) {
          d.totalDeliveries = Math.max(
            0,
            d.totalDeliveries + delta.totalDeliveriesDelta
          );
        }
        d.updatedAt = new Date();
        return { ...d };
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
        let all = Array.from(drivers.values()).filter(
          (d) => d.organizationId === organizationId
        );
        if (hubId) all = all.filter((d) => d.hubId === hubId);
        else if (allowedHubIds) {
          all = all.filter((d) => allowedHubIds.includes(d.hubId));
        }
        if (availabilityStatus) {
          all = all.filter((d) => d.availabilityStatus === availabilityStatus);
        }
        if (typeof isVerified === 'boolean') {
          all = all.filter((d) => d.isVerified === isVerified);
        }
        all.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        const start = (page - 1) * limit;
        return { items: all.slice(start, start + limit), total: all.length };
      },
      async deleteByOrgAndId(organizationId, driverId) {
        const d = drivers.get(driverId);
        if (!d || d.organizationId !== organizationId) return false;
        return drivers.delete(driverId);
      },
    },
  };
}
