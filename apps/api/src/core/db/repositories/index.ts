import mongoose from 'mongoose';
import { createAuthRepositories } from '../../../modules/auth/auth.repository.js';
import { createDeliveryRepository } from '../../../modules/deliveries/delivery.repository.js';
import { createDispatchRepository } from '../../../modules/dispatch/dispatch.repository.js';
import { createFleetRepositories } from '../../../modules/fleet/fleet.repository.js';
import { createOrganizationRepositories } from '../../../modules/organizations/organization.repository.js';
import { createDeliveryProofRepository } from '../../../modules/pod/pod.repository.js';
import { createTrackingRepository } from '../../../modules/tracking/tracking.repository.js';
import { createCoreRepositories } from './core.repository.js';
import type { DbSession, Phase2Repositories } from './types.js';

/**
 * Composes all modular Mongoose repositories behind the shared Phase2Repositories
 * contract and provides MongoDB Replica Set (rs0 / Atlas M0) ACID transactions.
 */
export function createMongooseRepositories(): Phase2Repositories {
  const core = createCoreRepositories();
  const auth = createAuthRepositories();
  const orgs = createOrganizationRepositories();
  const fleet = createFleetRepositories();

  return {
    ...auth,
    ...orgs,
    ...core,
    ...fleet,
    deliveries: createDeliveryRepository(),
    assignments: createDispatchRepository(),
    locationHistory: createTrackingRepository(),
    proofs: createDeliveryProofRepository(),

    async runInTransaction<T>(fn: (session?: DbSession) => Promise<T>): Promise<T> {
      const session = await mongoose.startSession();
      try {
        let result!: T;
        await session.withTransaction(async () => {
          result = await fn(session);
        });
        return result;
      } finally {
        await session.endSession();
      }
    },
  };
}
