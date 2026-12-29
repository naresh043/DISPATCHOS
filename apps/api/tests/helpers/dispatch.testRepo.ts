import type {
  DeliveryAssignmentRecord,
  DeliveryAssignmentRepository,
} from '../../src/core/db/repositories/types.js';
import { fakeObjectId, type TestStores } from './types.js';

export function createTestDispatchRepository(
  stores: Pick<TestStores, 'assignments'>
): DeliveryAssignmentRepository {
  const { assignments } = stores;
  return {
    async findByOrgAndId(organizationId, assignmentId) {
      const a = assignments.get(assignmentId);
      if (!a || a.organizationId !== organizationId) return null;
      return { ...a };
    },
    async findActiveOfferedByDelivery(organizationId, deliveryId) {
      for (const a of assignments.values()) {
        if (
          a.organizationId === organizationId &&
          a.deliveryId === deliveryId &&
          a.status === 'OFFERED'
        ) {
          return { ...a };
        }
      }
      return null;
    },
    async findActiveAcceptedByDelivery(organizationId, deliveryId) {
      for (const a of assignments.values()) {
        if (
          a.organizationId === organizationId &&
          a.deliveryId === deliveryId &&
          a.status === 'ACCEPTED'
        ) {
          return { ...a };
        }
      }
      return null;
    },
    async findExpiredOffered(now, limit = 50) {
      return Array.from(assignments.values())
        .filter((a) => a.status === 'OFFERED' && a.expiresAt <= now)
        .sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime())
        .slice(0, limit)
        .map((a) => ({ ...a }));
    },
    async listByDelivery(organizationId, deliveryId) {
      return Array.from(assignments.values())
        .filter(
          (a) =>
            a.organizationId === organizationId && a.deliveryId === deliveryId
        )
        .sort((a, b) => a.attemptNumber - b.attemptNumber)
        .map((a) => ({ ...a }));
    },
    async listByDriver(organizationId, driverId, statuses) {
      return Array.from(assignments.values())
        .filter(
          (a) =>
            a.organizationId === organizationId &&
            a.driverId === driverId &&
            (!statuses || statuses.includes(a.status))
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map((a) => ({ ...a }));
    },
    async listOfferedByOrganization(organizationId) {
      return Array.from(assignments.values())
        .filter(
          (a) => a.organizationId === organizationId && a.status === 'OFFERED'
        )
        .sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime())
        .map((a) => ({ ...a }));
    },
    async create(data) {
      // Mirror MongoDB partial unique indexes on OFFERED and ACCEPTED per deliveryId
      if (data.status === 'OFFERED' || data.status === 'ACCEPTED') {
        for (const existing of assignments.values()) {
          if (
            existing.deliveryId === data.deliveryId &&
            existing.status === data.status
          ) {
            const dupErr = new Error(
              `Duplicate ${data.status} assignment for delivery ${data.deliveryId}`
            );
            (dupErr as { code?: number }).code = 11000;
            throw dupErr;
          }
        }
      }
      const now = new Date();
      const record: DeliveryAssignmentRecord = {
        id: fakeObjectId(),
        ...data,
        createdAt: now,
        updatedAt: now,
      };
      assignments.set(record.id, record);
      return { ...record };
    },
    async transitionStatus({
      organizationId,
      assignmentId,
      expectedStatus,
      toStatus,
      respondedAt,
      rejectionReason,
    }) {
      const a = assignments.get(assignmentId);
      if (!a || a.organizationId !== organizationId || a.status !== expectedStatus) {
        return null;
      }
      a.status = toStatus;
      if (respondedAt !== undefined) a.respondedAt = respondedAt;
      if (rejectionReason !== undefined) a.rejectionReason = rejectionReason;
      a.updatedAt = new Date();
      return { ...a };
    },
  };
}
