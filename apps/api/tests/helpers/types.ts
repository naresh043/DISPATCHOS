import { randomBytes } from 'node:crypto';
import type { EmailMessage, EmailService } from '../../src/core/adapters/email/emailService.js';
import type {
  ApiKeyRecord,
  AuditLogRecord,
  DeliveryAssignmentRecord,
  DeliveryProofRecord,
  DeliveryRecord,
  DeliveryZoneRecord,
  DriverRecord,
  HubRecord,
  IdempotencyKeyRecord,
  LocationHistoryRecord,
  MembershipRecord,
  OrganizationRecord,
  OutboxEventRecord,
  PasswordResetTokenRecord,
  RefreshTokenRecord,
  SubscriptionRecord,
  UserRecord,
  VehicleRecord,
} from '../../src/core/db/repositories/types.js';

export function fakeObjectId(): string {
  return randomBytes(12).toString('hex');
}

export class TestEmailService implements EmailService {
  public readonly sent: EmailMessage[] = [];
  public async sendEmail(message: EmailMessage): Promise<void> {
    this.sent.push(message);
  }
}

export interface TestStores {
  users: Map<string, UserRecord>;
  refreshTokens: Map<string, RefreshTokenRecord>;
  passwordResetTokens: Map<string, PasswordResetTokenRecord>;
  organizations: Map<string, OrganizationRecord>;
  subscriptions: Map<string, SubscriptionRecord>;
  memberships: Map<string, MembershipRecord>;
  auditLogs: AuditLogRecord[];
  hubs: Map<string, HubRecord>;
  zones: Map<string, DeliveryZoneRecord>;
  vehicles: Map<string, VehicleRecord>;
  drivers: Map<string, DriverRecord>;
  deliveries: Map<string, DeliveryRecord>;
  apiKeys: Map<string, ApiKeyRecord>;
  idempotencyKeys: Map<string, IdempotencyKeyRecord>;
  outboxEvents: OutboxEventRecord[];
  assignments: Map<string, DeliveryAssignmentRecord>;
  locationHistory: LocationHistoryRecord[];
  proofs: Map<string, DeliveryProofRecord>;
}
