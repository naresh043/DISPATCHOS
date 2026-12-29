import { Types } from 'mongoose';
import {
  AuditLogModel,
  type AuditLogDocument,
} from '../models/AuditLog.model.js';
import {
  IdempotencyKeyModel,
  type IdempotencyKeyDocument,
} from '../models/IdempotencyKey.model.js';
import {
  OutboxEventModel,
  type OutboxEventDocument,
} from '../models/OutboxEvent.model.js';
import { asSession, isValidObjectId } from './mongooseHelpers.js';
import type {
  AuditLogRecord,
  AuditLogRepository,
  IdempotencyKeyRecord,
  IdempotencyKeyRepository,
  OutboxEventRecord,
  OutboxEventRepository,
} from './types.js';

function mapAuditLog(doc: AuditLogDocument): AuditLogRecord {
  return {
    id: doc._id.toString(),
    actorUserId: doc.actorUserId ? doc.actorUserId.toString() : null,
    organizationId: doc.organizationId ? doc.organizationId.toString() : null,
    actorRole: doc.actorRole,
    action: doc.action,
    resourceType: doc.resourceType,
    resourceId: doc.resourceId,
    metadata: (doc.metadata as Record<string, unknown>) ?? {},
    ipAddress: doc.ipAddress,
    userAgent: doc.userAgent,
    requestId: doc.requestId,
    createdAt: doc.createdAt,
  };
}

function mapIdempotencyKey(doc: IdempotencyKeyDocument): IdempotencyKeyRecord {
  return {
    scope: doc.scope,
    key: doc.key,
    requestHash: doc.requestHash,
    responseStatus: doc.responseStatus,
    responseBody: (doc.responseBody as Record<string, unknown>) ?? {},
    expiresAt: doc.expiresAt,
    createdAt: doc.createdAt,
  };
}

function mapOutboxEvent(doc: OutboxEventDocument): OutboxEventRecord {
  return {
    id: doc._id.toString(),
    organizationId: doc.organizationId ? doc.organizationId.toString() : null,
    eventType: doc.eventType,
    aggregateType: doc.aggregateType,
    aggregateId: doc.aggregateId,
    payload: (doc.payload as Record<string, unknown>) ?? {},
    status: doc.status,
    attempts: doc.attempts,
    lastError: doc.lastError,
    processedAt: doc.processedAt,
    createdAt: doc.createdAt,
  };
}

export function createCoreRepositories(): {
  auditLogs: AuditLogRepository;
  idempotencyKeys: IdempotencyKeyRepository;
  outboxEvents: OutboxEventRepository;
} {
  return {
    auditLogs: {
      async append(entry, session) {
        const [doc] = await AuditLogModel.create(
          [
            {
              ...entry,
              actorUserId: entry.actorUserId
                ? new Types.ObjectId(entry.actorUserId)
                : null,
              organizationId: entry.organizationId
                ? new Types.ObjectId(entry.organizationId)
                : null,
            },
          ],
          { session: asSession(session) }
        );
        if (!doc) throw new Error('Failed to write audit log');
        return mapAuditLog(doc);
      },
      async list({ page, limit, organizationId, actorUserId, action }) {
        const filter: Record<string, unknown> = {};
        if (organizationId && isValidObjectId(organizationId)) {
          filter['organizationId'] = new Types.ObjectId(organizationId);
        }
        if (actorUserId && isValidObjectId(actorUserId)) {
          filter['actorUserId'] = new Types.ObjectId(actorUserId);
        }
        if (action && action.trim().length > 0) {
          filter['action'] = action.trim();
        }
        const [docs, total] = await Promise.all([
          AuditLogModel.find(filter)
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .exec(),
          AuditLogModel.countDocuments(filter).exec(),
        ]);
        return { items: docs.map(mapAuditLog), total };
      },
    },

    idempotencyKeys: {
      async find(scope, key) {
        const doc = await IdempotencyKeyModel.findOne({ scope, key }).exec();
        return doc ? mapIdempotencyKey(doc) : null;
      },
      async save(record) {
        const [doc] = await IdempotencyKeyModel.create([record]);
        if (!doc) throw new Error('Failed to save idempotency key');
        return mapIdempotencyKey(doc);
      },
    },

    outboxEvents: {
      async append(event, session) {
        const [doc] = await OutboxEventModel.create(
          [
            {
              ...event,
              organizationId: event.organizationId
                ? new Types.ObjectId(event.organizationId)
                : null,
              status: 'PENDING',
              attempts: 0,
              lastError: null,
              processedAt: null,
            },
          ],
          { session: asSession(session) }
        );
        if (!doc) throw new Error('Failed to append outbox event');
        return mapOutboxEvent(doc);
      },
      async listByOrganization(organizationId, limit = 50) {
        if (!isValidObjectId(organizationId)) return [];
        const docs = await OutboxEventModel.find({
          organizationId: new Types.ObjectId(organizationId),
        })
          .sort({ createdAt: -1 })
          .limit(limit)
          .exec();
        return docs.map(mapOutboxEvent);
      },
    },
  };
}
