import type {
  DeliveryProofRecord,
  DeliveryProofRepository,
} from '../../src/core/db/repositories/types.js';
import { fakeObjectId, type TestStores } from './types.js';

export function createTestDeliveryProofRepository(
  stores: Pick<TestStores, 'proofs'>
): DeliveryProofRepository {
  const { proofs } = stores;

  return {
    async findByDeliveryId(organizationId, deliveryId) {
      for (const p of proofs.values()) {
        if (p.organizationId === organizationId && p.deliveryId === deliveryId) {
          return { ...p };
        }
      }
      return null;
    },
    async upsertForDelivery(data) {
      for (const p of proofs.values()) {
        if (p.deliveryId === data.deliveryId) {
          return { ...p };
        }
      }
      const now = new Date();
      const record: DeliveryProofRecord = {
        id: fakeObjectId(),
        ...data,
        createdAt: now,
        updatedAt: now,
      };
      proofs.set(record.id, record);
      return { ...record };
    },
    async updateByDeliveryId(organizationId, deliveryId, patch) {
      for (const p of proofs.values()) {
        if (p.organizationId === organizationId && p.deliveryId === deliveryId) {
          Object.assign(p, patch, { updatedAt: new Date() });
          return { ...p };
        }
      }
      return null;
    },
    async incrementOtpAttempts(organizationId, deliveryId) {
      for (const p of proofs.values()) {
        if (p.organizationId === organizationId && p.deliveryId === deliveryId) {
          p.otpAttempts += 1;
          p.updatedAt = new Date();
          return { ...p };
        }
      }
      return null;
    },
  };
}
