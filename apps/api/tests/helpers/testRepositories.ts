import type { Phase2Repositories } from '../../src/core/db/repositories/types.js';
import { createTestAuthRepositories } from './auth.testRepo.js';
import { createTestCoreRepositories } from './core.testRepo.js';
import { createTestDeliveryRepository } from './delivery.testRepo.js';
import { createTestDispatchRepository } from './dispatch.testRepo.js';
import { createTestFleetRepositories } from './fleet.testRepo.js';
import { createTestOrganizationRepositories } from './organization.testRepo.js';
import { createTestDeliveryProofRepository } from './pod.testRepo.js';
import { createTestTrackingRepository } from './tracking.testRepo.js';
import { TestEmailService, type TestStores } from './types.js';

export { TestEmailService, type TestStores };

/**
 * TEST-ONLY in-memory repository mirror matching the modular Mongoose
 * repositories 1:1 for fast offline Vitest runs when MongoDB is unavailable.
 * Production code ALWAYS uses createMongooseRepositories().
 */
export function createTestRepositories(): {
  repos: Phase2Repositories;
  stores: TestStores;
} {
  const stores: TestStores = {
    users: new Map(),
    refreshTokens: new Map(),
    passwordResetTokens: new Map(),
    organizations: new Map(),
    subscriptions: new Map(),
    memberships: new Map(),
    auditLogs: [],
    hubs: new Map(),
    zones: new Map(),
    vehicles: new Map(),
    drivers: new Map(),
    deliveries: new Map(),
    apiKeys: new Map(),
    idempotencyKeys: new Map(),
    outboxEvents: [],
    assignments: new Map(),
    locationHistory: [],
    proofs: new Map(),
  };

  const repos: Phase2Repositories = {
    ...createTestAuthRepositories(stores),
    ...createTestOrganizationRepositories(stores),
    ...createTestCoreRepositories(stores),
    ...createTestFleetRepositories(stores),
    deliveries: createTestDeliveryRepository(stores),
    assignments: createTestDispatchRepository(stores),
    locationHistory: createTestTrackingRepository(stores),
    proofs: createTestDeliveryProofRepository(stores),
    async runInTransaction<T>(fn: () => Promise<T>): Promise<T> {
      return fn();
    },
  };

  return { repos, stores };
}
