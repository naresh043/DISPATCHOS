import type {
  AuditLogRecord,
  AuditLogRepository,
  IdempotencyKeyRecord,
  IdempotencyKeyRepository,
  OutboxEventRecord,
  OutboxEventRepository,
} from '../../src/core/db/repositories/types.js';
import { fakeObjectId, type TestStores } from './types.js';

export function createTestCoreRepositories(
  stores: Pick<TestStores, 'auditLogs' | 'idempotencyKeys' | 'outboxEvents'>
): {
  auditLogs: AuditLogRepository;
  idempotencyKeys: IdempotencyKeyRepository;
  outboxEvents: OutboxEventRepository;
} {
  const { auditLogs, idempotencyKeys, outboxEvents } = stores;
  return {
    auditLogs: {
      async append(entry) {
        const record: AuditLogRecord = {
          id: fakeObjectId(),
          ...entry,
          createdAt: new Date(),
        };
        auditLogs.unshift(record);
        return { ...record };
      },
      async list({ page, limit, organizationId, actorUserId, action }) {
        let all = [...auditLogs];
        if (organizationId) {
          all = all.filter((l) => l.organizationId === organizationId);
        }
        if (actorUserId) {
          all = all.filter((l) => l.actorUserId === actorUserId);
        }
        if (action?.trim()) {
          all = all.filter((l) => l.action === action.trim());
        }
        const total = all.length;
        const start = (page - 1) * limit;
        return { items: all.slice(start, start + limit), total };
      },
    },
    idempotencyKeys: {
      async find(scope, key) {
        const r = idempotencyKeys.get(`${scope}:${key}`);
        return r ? { ...r } : null;
      },
      async save(record) {
        const full: IdempotencyKeyRecord = { ...record, createdAt: new Date() };
        idempotencyKeys.set(`${record.scope}:${record.key}`, full);
        return { ...full };
      },
    },
    outboxEvents: {
      async append(event) {
        const record: OutboxEventRecord = {
          id: fakeObjectId(),
          ...event,
          status: 'PENDING',
          attempts: 0,
          lastError: null,
          processedAt: null,
          createdAt: new Date(),
        };
        outboxEvents.unshift(record);
        return { ...record };
      },
      async listByOrganization(organizationId, limit = 50) {
        return outboxEvents
          .filter((e) => e.organizationId === organizationId)
          .slice(0, limit);
      },
    },
  };
}
