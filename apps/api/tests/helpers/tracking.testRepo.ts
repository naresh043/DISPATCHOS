import type {
  LocationHistoryRecord,
  LocationHistoryRepository,
} from '../../src/core/db/repositories/types.js';
import { fakeObjectId, type TestStores } from './types.js';

export function createTestTrackingRepository(
  stores: Pick<TestStores, 'locationHistory'>
): LocationHistoryRepository {
  const { locationHistory } = stores;
  return {
    async append(data) {
      const record: LocationHistoryRecord = {
        id: fakeObjectId(),
        ...data,
        createdAt: new Date(),
      };
      locationHistory.push(record);
      return { ...record };
    },
    async listByDelivery(organizationId, deliveryId, limit = 150) {
      return locationHistory
        .filter(
          (e) =>
            e.organizationId === organizationId && e.deliveryId === deliveryId
        )
        .sort((a, b) => a.recordedAt.getTime() - b.recordedAt.getTime())
        .slice(-limit)
        .map((e) => ({ ...e }));
    },
    async listRecentByDeliveryPublic(deliveryId, limit = 100) {
      return locationHistory
        .filter((e) => e.deliveryId === deliveryId)
        .sort((a, b) => a.recordedAt.getTime() - b.recordedAt.getTime())
        .slice(-limit)
        .map((e) => ({ ...e }));
    },
    async findLatestByDriver(organizationId, driverId) {
      const matches = locationHistory
        .filter(
          (e) => e.organizationId === organizationId && e.driverId === driverId
        )
        .sort((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime());
      return matches[0] ? { ...matches[0] } : null;
    },
  };
}
