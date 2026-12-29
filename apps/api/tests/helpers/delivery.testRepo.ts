import type {
  DeliveryRecord,
  DeliveryRepository,
} from '../../src/core/db/repositories/types.js';
import { fakeObjectId, type TestStores } from './types.js';

export function createTestDeliveryRepository(
  stores: Pick<TestStores, 'deliveries'>
): DeliveryRepository {
  const { deliveries } = stores;
  return {
    async findByOrgAndId(organizationId, deliveryId) {
      const d = deliveries.get(deliveryId);
      if (!d || d.organizationId !== organizationId) return null;
      return { ...d, statusHistory: [...d.statusHistory] };
    },
    async findByCustomerAndId(customerId, deliveryId) {
      const d = deliveries.get(deliveryId);
      if (!d || d.customerId !== customerId) return null;
      return { ...d, statusHistory: [...d.statusHistory] };
    },
    async findByTrackingToken(trackingToken) {
      for (const d of deliveries.values()) {
        if (d.trackingToken === trackingToken) {
          return { ...d, statusHistory: [...d.statusHistory] };
        }
      }
      return null;
    },
    async findByOrgAndExternalRef(organizationId, externalReferenceId) {
      for (const d of deliveries.values()) {
        if (
          d.organizationId === organizationId &&
          d.externalReferenceId === externalReferenceId
        ) {
          return { ...d, statusHistory: [...d.statusHistory] };
        }
      }
      return null;
    },
    async create(data) {
      const now = new Date();
      const record: DeliveryRecord = {
        id: fakeObjectId(),
        ...data,
        statusHistory: [...data.statusHistory],
        createdAt: now,
        updatedAt: now,
      };
      deliveries.set(record.id, record);
      return { ...record, statusHistory: [...record.statusHistory] };
    },
    async transitionStatus({
      organizationId,
      deliveryId,
      expectedCurrentStatus,
      toStatus,
      historyEntry,
      assignedDriverId,
      deliveredAt,
    }) {
      const d = deliveries.get(deliveryId);
      if (
        !d ||
        d.organizationId !== organizationId ||
        d.deliveryStatus !== expectedCurrentStatus
      ) {
        return null;
      }
      d.deliveryStatus = toStatus;
      if (assignedDriverId !== undefined) d.assignedDriverId = assignedDriverId;
      if (deliveredAt !== undefined) d.deliveredAt = deliveredAt;
      d.statusHistory.push(historyEntry);
      d.updatedAt = new Date();
      return { ...d, statusHistory: [...d.statusHistory] };
    },
    async updatePaymentStatus({
      organizationId,
      deliveryId,
      expectedPaymentStatus,
      toPaymentStatus,
    }) {
      const d = deliveries.get(deliveryId);
      if (
        !d ||
        d.organizationId !== organizationId ||
        d.paymentStatus !== expectedPaymentStatus
      ) {
        return null;
      }
      d.paymentStatus = toPaymentStatus;
      d.updatedAt = new Date();
      return { ...d, statusHistory: [...d.statusHistory] };
    },
    async setRating({ customerId, deliveryId, rating }) {
      const d = deliveries.get(deliveryId);
      if (!d || d.customerId !== customerId || d.deliveryStatus !== 'DELIVERED') {
        return null;
      }
      d.rating = rating;
      d.updatedAt = new Date();
      return { ...d, statusHistory: [...d.statusHistory] };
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
      let all = Array.from(deliveries.values());
      if (organizationId) {
        all = all.filter((d) => d.organizationId === organizationId);
      }
      if (hubId) all = all.filter((d) => d.hubId === hubId);
      else if (allowedHubIds) {
        all = all.filter((d) => allowedHubIds.includes(d.hubId));
      }
      if (assignedDriverId) {
        all = all.filter((d) => d.assignedDriverId === assignedDriverId);
      } else if (driverId) {
        all = all.filter((d) => d.assignedDriverId === driverId);
      }
      if (customerId) all = all.filter((d) => d.customerId === customerId);
      if (status) all = all.filter((d) => d.deliveryStatus === status);
      if (paymentStatus) {
        all = all.filter((d) => d.paymentStatus === paymentStatus);
      }
      if (fromDate) all = all.filter((d) => d.createdAt >= fromDate);
      if (toDate) all = all.filter((d) => d.createdAt <= toDate);
      if (search?.trim()) {
        const q = search.trim().toLowerCase();
        all = all.filter(
          (d) =>
            d.trackingToken.toLowerCase().includes(q) ||
            (d.externalReferenceId?.toLowerCase().includes(q) ?? false) ||
            d.pickup.address.toLowerCase().includes(q) ||
            d.dropoff.address.toLowerCase().includes(q) ||
            d.dropoff.contactName.toLowerCase().includes(q)
        );
      }
      all.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      const start = (page - 1) * limit;
      return {
        items: all
          .slice(start, start + limit)
          .map((d) => ({ ...d, statusHistory: [...d.statusHistory] })),
        total: all.length,
      };
    },
  };
}
