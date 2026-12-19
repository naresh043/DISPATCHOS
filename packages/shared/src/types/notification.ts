import type { EntityId, ISODateString } from './common.js';

export const NOTIFICATION_CHANNELS = {
  IN_APP: 'IN_APP',
  EMAIL: 'EMAIL',
} as const;

export type NotificationChannel =
  (typeof NOTIFICATION_CHANNELS)[keyof typeof NOTIFICATION_CHANNELS];

export interface NotificationDto {
  id: EntityId;
  organizationId: EntityId | null;
  userId: EntityId;
  channel: NotificationChannel;
  type: string;
  title: string;
  body: string;
  metadata: Record<string, unknown>;
  readAt: ISODateString | null;
  createdAt: ISODateString;
}

export interface AuditLogDto {
  id: EntityId;
  organizationId: EntityId | null;
  actorUserId: EntityId | null;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata: Record<string, unknown>;
  ipAddress: string;
  userAgent: string;
  requestId: string;
  createdAt: ISODateString;
}
