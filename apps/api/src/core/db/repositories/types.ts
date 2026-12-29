import type {
  AssignmentStatus,
  DeliveryContactPoint,
  DeliveryPricing,
  DeliveryRating,
  DeliveryStatus,
  DispatchAssignedBy,
  DispatchScoreBreakdown,
  DriverAvailabilityStatus,
  FailureReasonCode,
  GeoPoint,
  GeoPolygon,
  GlobalRole,
  IntakeChannel,
  MembershipStatus,
  OrganizationSettings,
  OrganizationStatus,
  OrganizationType,
  PackagePriority,
  PackageSpec,
  PaymentMethod,
  PaymentStatus,
  PlanCode,
  SubscriptionStatus,
  TenantRole,
  VehicleStatus,
  VehicleType,
} from '@dispatchos/shared';

export type DbSession = unknown;

export interface UserRecord {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  normalizedEmail: string;
  passwordHash: string;
  globalRole: GlobalRole;
  phoneNumber: string;
  avatarUrl: string | null;
  isEmailVerified: boolean;
  isActive: boolean;
  lastLoginAt: Date | null;
  passwordChangedAt: Date | null;
  savedAddresses: Array<{
    id: string;
    label: string;
    address: string;
    location: { type: 'Point'; coordinates: [number, number] };
  }>;
  createdAt: Date;
  updatedAt: Date;
}

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  familyId: string;
  replacedByTokenHash: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
  userAgent: string;
  ipAddress: string;
  createdAt: Date;
}

export interface PasswordResetTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

export interface OrganizationRecord {
  id: string;
  name: string;
  slug: string;
  organizationType: OrganizationType;
  status: OrganizationStatus;
  ownerId: string;
  contactEmail: string | null;
  phoneNumber: string | null;
  address: string | null;
  timezone: string;
  currency: string;
  settings: OrganizationSettings;
  createdAt: Date;
  updatedAt: Date;
}

export interface SubscriptionRecord {
  id: string;
  organizationId: string;
  planCode: PlanCode;
  status: SubscriptionStatus;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
}

export interface MembershipRecord {
  id: string;
  organizationId: string;
  userId: string | null;
  role: TenantRole;
  status: MembershipStatus;
  hubIds: string[];
  invitedBy: string | null;
  inviteEmail: string | null;
  inviteTokenHash: string | null;
  inviteExpiresAt: Date | null;
  joinedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuditLogRecord {
  id: string;
  actorUserId: string | null;
  organizationId: string | null;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata: Record<string, unknown>;
  ipAddress: string;
  userAgent: string;
  requestId: string;
  createdAt: Date;
}

export interface HubRecord {
  id: string;
  organizationId: string;
  name: string;
  code: string;
  address: string;
  location: GeoPoint;
  serviceRadiusKm: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface DeliveryZoneRecord {
  id: string;
  organizationId: string;
  hubId: string;
  name: string;
  geometry: GeoPolygon;
  baseFeeMinor: number;
  perKmFeeMinor: number;
  slaMinutes: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface VehicleRecord {
  id: string;
  organizationId: string;
  plateNumber: string;
  type: VehicleType;
  maxWeightKg: number;
  maxVolumeLiters: number;
  status: VehicleStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface DriverRecord {
  id: string;
  organizationId: string;
  userId: string;
  hubId: string;
  vehicleId: string | null;
  isVerified: boolean;
  availabilityStatus: DriverAvailabilityStatus;
  currentLocation: GeoPoint;
  lastLocationAt: Date | null;
  activeDeliveryCount: number;
  pendingOfferCount: number;
  maxConcurrentDeliveries: number;
  reliabilityScore: number;
  totalDeliveries: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface DeliveryStatusHistoryRecord {
  from: DeliveryStatus | null;
  to: DeliveryStatus;
  actorId: string | null;
  actorRole: string;
  reason?: string | null;
  timestamp: Date;
}

export interface DeliveryRecord {
  id: string;
  organizationId: string;
  hubId: string;
  zoneId: string | null;
  customerId: string | null;
  intakeChannel: IntakeChannel;
  trackingToken: string;
  externalReferenceId: string | null;
  pickup: DeliveryContactPoint;
  dropoff: DeliveryContactPoint;
  package: PackageSpec;
  pricing: DeliveryPricing;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  deliveryStatus: DeliveryStatus;
  assignedDriverId: string | null;
  slaDeadlineAt: Date;
  deliveredAt: Date | null;
  statusHistory: DeliveryStatusHistoryRecord[];
  rating: {
    score: number;
    comment: string;
    ratedAt: Date;
  } | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ApiKeyRecord {
  id: string;
  organizationId: string;
  name: string;
  keyPrefix: string;
  keyHash: string;
  scopes: string[];
  webhookUrl: string | null;
  webhookSecretEncrypted: string | null;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface IdempotencyKeyRecord {
  scope: string;
  key: string;
  requestHash: string;
  responseStatus: number;
  responseBody: Record<string, unknown>;
  expiresAt: Date;
  createdAt: Date;
}

export interface OutboxEventRecord {
  id: string;
  organizationId: string | null;
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  payload: Record<string, unknown>;
  status: 'PENDING' | 'PROCESSED' | 'FAILED';
  attempts: number;
  lastError: string | null;
  processedAt: Date | null;
  createdAt: Date;
}

export interface DeliveryAssignmentRecord {
  id: string;
  organizationId: string;
  deliveryId: string;
  driverId: string;
  assignedBy: DispatchAssignedBy;
  assignedByUserId: string | null;
  scoreBreakdown: DispatchScoreBreakdown | null;
  status: AssignmentStatus;
  attemptNumber: number;
  offeredAt: Date;
  expiresAt: Date;
  respondedAt: Date | null;
  rejectionReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface LocationHistoryRecord {
  id: string;
  organizationId: string;
  driverId: string;
  deliveryId: string | null;
  location: GeoPoint;
  heading: number;
  speedKmh: number;
  recordedAt: Date;
  expiresAt: Date;
  createdAt: Date;
}

export interface Paginated<T> {
  items: T[];
  total: number;
}

export interface UserRepository {
  findById(id: string, opts?: { includePasswordHash?: boolean; session?: DbSession }): Promise<UserRecord | null>;
  findByNormalizedEmail(email: string, opts?: { includePasswordHash?: boolean; session?: DbSession }): Promise<UserRecord | null>;
  create(
    data: {
      firstName: string;
      lastName: string;
      email: string;
      normalizedEmail: string;
      passwordHash: string;
      globalRole: GlobalRole;
      phoneNumber: string;
      isEmailVerified?: boolean;
      isActive?: boolean;
    },
    session?: DbSession
  ): Promise<UserRecord>;
  updateLastLogin(id: string, at: Date, session?: DbSession): Promise<void>;
  updatePassword(id: string, passwordHash: string, changedAt: Date, session?: DbSession): Promise<void>;
}

export interface RefreshTokenRepository {
  create(
    data: Omit<RefreshTokenRecord, 'id' | 'createdAt'>,
    session?: DbSession
  ): Promise<RefreshTokenRecord>;
  findByTokenHash(tokenHash: string, session?: DbSession): Promise<RefreshTokenRecord | null>;
  /**
   * Atomically marks an active (unrevoked, unexpired) refresh token as revoked
   * and records replacedByTokenHash. Returns the updated record if claimed, or
   * null if another request already revoked/rotated it (prevents double-spend races).
   */
  consumeActiveToken(
    tokenHash: string,
    replacedByTokenHash: string,
    revokedAt: Date,
    session?: DbSession
  ): Promise<RefreshTokenRecord | null>;
  revokeFamily(familyId: string, revokedAt: Date, session?: DbSession): Promise<number>;
  revokeAllForUser(userId: string, revokedAt: Date, session?: DbSession): Promise<number>;
}

export interface PasswordResetTokenRepository {
  create(
    data: { userId: string; tokenHash: string; expiresAt: Date },
    session?: DbSession
  ): Promise<PasswordResetTokenRecord>;
  invalidateAllForUser(userId: string, usedAt: Date, session?: DbSession): Promise<void>;
  consumeValidToken(
    tokenHash: string,
    now: Date,
    session?: DbSession
  ): Promise<PasswordResetTokenRecord | null>;
}

export interface OrganizationRepository {
  findById(id: string, session?: DbSession): Promise<OrganizationRecord | null>;
  findBySlug(slug: string, session?: DbSession): Promise<OrganizationRecord | null>;
  create(
    data: {
      name: string;
      slug: string;
      organizationType: OrganizationType;
      status: OrganizationStatus;
      ownerId: string;
      contactEmail: string | null;
      phoneNumber: string | null;
      address: string | null;
      timezone: string;
      currency: string;
      settings: OrganizationSettings;
    },
    session?: DbSession
  ): Promise<OrganizationRecord>;
  updateById(
    id: string,
    patch: Partial<{
      name: string;
      organizationType: OrganizationType;
      contactEmail: string | null;
      phoneNumber: string | null;
      address: string | null;
      timezone: string;
      currency: string;
      settings: OrganizationSettings;
    }>,
    session?: DbSession
  ): Promise<OrganizationRecord | null>;
  updateStatus(
    id: string,
    status: OrganizationStatus,
    session?: DbSession
  ): Promise<OrganizationRecord | null>;
  listAll(params: {
    page: number;
    limit: number;
    status?: OrganizationStatus;
    search?: string;
  }): Promise<Paginated<OrganizationRecord>>;
}

export interface SubscriptionRepository {
  createDefaultFree(organizationId: string, now: Date, session?: DbSession): Promise<SubscriptionRecord>;
  findByOrganizationId(organizationId: string, session?: DbSession): Promise<SubscriptionRecord | null>;
  incrementDeliveriesCount(
    organizationId: string,
    delta: number,
    session?: DbSession
  ): Promise<void>;
}

export interface MembershipRepository {
  findByOrgAndUser(
    organizationId: string,
    userId: string,
    session?: DbSession
  ): Promise<MembershipRecord | null>;
  findByOrgAndId(
    organizationId: string,
    membershipId: string,
    session?: DbSession
  ): Promise<MembershipRecord | null>;
  findByUserId(userId: string, opts?: { status?: MembershipStatus; session?: DbSession }): Promise<MembershipRecord[]>;
  findByInviteTokenHash(tokenHash: string, session?: DbSession): Promise<MembershipRecord | null>;
  findPendingInviteByEmail(
    organizationId: string,
    inviteEmail: string,
    session?: DbSession
  ): Promise<MembershipRecord | null>;
  create(
    data: {
      organizationId: string;
      userId: string | null;
      role: TenantRole;
      status: MembershipStatus;
      hubIds: string[];
      invitedBy: string | null;
      inviteEmail: string | null;
      inviteTokenHash: string | null;
      inviteExpiresAt: Date | null;
      joinedAt: Date | null;
    },
    session?: DbSession
  ): Promise<MembershipRecord>;
  acceptInvitation(
    membershipId: string,
    organizationId: string,
    userId: string,
    joinedAt: Date,
    session?: DbSession
  ): Promise<MembershipRecord | null>;
  updateRoleAndHubs(
    organizationId: string,
    membershipId: string,
    role: TenantRole,
    hubIds: string[],
    session?: DbSession
  ): Promise<MembershipRecord | null>;
  updateStatus(
    organizationId: string,
    membershipId: string,
    status: MembershipStatus,
    session?: DbSession
  ): Promise<MembershipRecord | null>;
  listByOrganization(params: {
    organizationId: string;
    page: number;
    limit: number;
    status?: MembershipStatus;
    role?: TenantRole;
  }): Promise<Paginated<MembershipRecord>>;
}

export interface AuditLogRepository {
  append(
    entry: Omit<AuditLogRecord, 'id' | 'createdAt'>,
    session?: DbSession
  ): Promise<AuditLogRecord>;
  list(params: {
    page: number;
    limit: number;
    organizationId?: string;
    actorUserId?: string;
    action?: string;
  }): Promise<Paginated<AuditLogRecord>>;
}

export interface HubRepository {
  findByOrgAndId(
    organizationId: string,
    hubId: string,
    session?: DbSession
  ): Promise<HubRecord | null>;
  findByOrgAndCode(
    organizationId: string,
    code: string,
    session?: DbSession
  ): Promise<HubRecord | null>;
  create(
    data: Omit<HubRecord, 'id' | 'createdAt' | 'updatedAt'>,
    session?: DbSession
  ): Promise<HubRecord>;
  updateByOrgAndId(
    organizationId: string,
    hubId: string,
    patch: Partial<
      Pick<HubRecord, 'name' | 'code' | 'address' | 'location' | 'serviceRadiusKm' | 'isActive'>
    >,
    session?: DbSession
  ): Promise<HubRecord | null>;
  listByOrganization(params: {
    organizationId: string;
    page: number;
    limit: number;
    allowedHubIds?: string[];
    isActive?: boolean;
    search?: string;
  }): Promise<Paginated<HubRecord>>;
}

export interface DeliveryZoneRepository {
  findByOrgAndId(
    organizationId: string,
    zoneId: string,
    session?: DbSession
  ): Promise<DeliveryZoneRecord | null>;
  create(
    data: Omit<DeliveryZoneRecord, 'id' | 'createdAt' | 'updatedAt'>,
    session?: DbSession
  ): Promise<DeliveryZoneRecord>;
  updateByOrgAndId(
    organizationId: string,
    zoneId: string,
    patch: Partial<
      Pick<
        DeliveryZoneRecord,
        'hubId' | 'name' | 'geometry' | 'baseFeeMinor' | 'perKmFeeMinor' | 'slaMinutes' | 'isActive'
      >
    >,
    session?: DbSession
  ): Promise<DeliveryZoneRecord | null>;
  listByOrganization(params: {
    organizationId: string;
    page: number;
    limit: number;
    allowedHubIds?: string[];
    hubId?: string;
    isActive?: boolean;
  }): Promise<Paginated<DeliveryZoneRecord>>;
  findContainingPoint(
    organizationId: string,
    point: [number, number]
  ): Promise<DeliveryZoneRecord | null>;
}

export interface VehicleRepository {
  findByOrgAndId(
    organizationId: string,
    vehicleId: string,
    session?: DbSession
  ): Promise<VehicleRecord | null>;
  findByOrgAndPlate(
    organizationId: string,
    plateNumber: string,
    session?: DbSession
  ): Promise<VehicleRecord | null>;
  create(
    data: Omit<VehicleRecord, 'id' | 'createdAt' | 'updatedAt'>,
    session?: DbSession
  ): Promise<VehicleRecord>;
  updateByOrgAndId(
    organizationId: string,
    vehicleId: string,
    patch: Partial<
      Pick<VehicleRecord, 'plateNumber' | 'type' | 'maxWeightKg' | 'maxVolumeLiters' | 'status'>
    >,
    session?: DbSession
  ): Promise<VehicleRecord | null>;
  listByOrganization(params: {
    organizationId: string;
    page: number;
    limit: number;
    status?: VehicleStatus;
    type?: VehicleType;
  }): Promise<Paginated<VehicleRecord>>;
}

export interface DriverRepository {
  findByOrgAndId(
    organizationId: string,
    driverId: string,
    session?: DbSession
  ): Promise<DriverRecord | null>;
  findByOrgAndUser(
    organizationId: string,
    userId: string,
    session?: DbSession
  ): Promise<DriverRecord | null>;
  create(
    data: Omit<DriverRecord, 'id' | 'createdAt' | 'updatedAt'>,
    session?: DbSession
  ): Promise<DriverRecord>;
  updateByOrgAndId(
    organizationId: string,
    driverId: string,
    patch: Partial<
      Pick<
        DriverRecord,
        | 'hubId'
        | 'vehicleId'
        | 'isVerified'
        | 'availabilityStatus'
        | 'currentLocation'
        | 'lastLocationAt'
        | 'maxConcurrentDeliveries'
      >
    >,
    session?: DbSession
  ): Promise<DriverRecord | null>;
  adjustCounters(
    organizationId: string,
    driverId: string,
    delta: {
      pendingOfferDelta?: number;
      activeDeliveryDelta?: number;
      totalDeliveriesDelta?: number;
    },
    session?: DbSession
  ): Promise<DriverRecord | null>;
  listByOrganization(params: {
    organizationId: string;
    page: number;
    limit: number;
    allowedHubIds?: string[];
    hubId?: string;
    availabilityStatus?: DriverAvailabilityStatus;
    isVerified?: boolean;
  }): Promise<Paginated<DriverRecord>>;
  deleteByOrgAndId(
    organizationId: string,
    driverId: string,
    session?: DbSession
  ): Promise<boolean>;
}

export interface DeliveryRepository {
  findByOrgAndId(
    organizationId: string,
    deliveryId: string,
    session?: DbSession
  ): Promise<DeliveryRecord | null>;
  findByCustomerAndId(
    customerId: string,
    deliveryId: string,
    session?: DbSession
  ): Promise<DeliveryRecord | null>;
  findByTrackingToken(trackingToken: string): Promise<DeliveryRecord | null>;
  findByOrgAndExternalRef(
    organizationId: string,
    externalReferenceId: string,
    session?: DbSession
  ): Promise<DeliveryRecord | null>;
  create(
    data: Omit<DeliveryRecord, 'id' | 'createdAt' | 'updatedAt'>,
    session?: DbSession
  ): Promise<DeliveryRecord>;
  transitionStatus(params: {
    organizationId: string;
    deliveryId: string;
    expectedCurrentStatus: DeliveryStatus;
    toStatus: DeliveryStatus;
    historyEntry: DeliveryStatusHistoryRecord;
    assignedDriverId?: string | null;
    deliveredAt?: Date | null;
    session?: DbSession;
  }): Promise<DeliveryRecord | null>;
  updatePaymentStatus(params: {
    organizationId: string;
    deliveryId: string;
    expectedPaymentStatus: PaymentStatus;
    toPaymentStatus: PaymentStatus;
    session?: DbSession;
  }): Promise<DeliveryRecord | null>;
  setRating(params: {
    customerId: string;
    deliveryId: string;
    rating: { score: number; comment: string; ratedAt: Date };
    session?: DbSession;
  }): Promise<DeliveryRecord | null>;
  listByScope(params: {
    organizationId?: string;
    allowedHubIds?: string[];
    assignedDriverId?: string;
    customerId?: string;
    status?: DeliveryStatus;
    paymentStatus?: PaymentStatus;
    hubId?: string;
    driverId?: string;
    priority?: PackagePriority;
    search?: string;
    fromDate?: Date;
    toDate?: Date;
    page: number;
    limit: number;
  }): Promise<Paginated<DeliveryRecord>>;
}

export interface ApiKeyRepository {
  findActiveByKeyHash(keyHash: string): Promise<ApiKeyRecord | null>;
  findByOrgAndId(
    organizationId: string,
    apiKeyId: string
  ): Promise<ApiKeyRecord | null>;
  create(
    data: Omit<ApiKeyRecord, 'id' | 'createdAt' | 'updatedAt'>,
    session?: DbSession
  ): Promise<ApiKeyRecord>;
  listByOrganization(organizationId: string): Promise<ApiKeyRecord[]>;
  touchLastUsed(id: string, at: Date): Promise<void>;
  revoke(
    organizationId: string,
    apiKeyId: string,
    revokedAt: Date
  ): Promise<ApiKeyRecord | null>;
}

export interface IdempotencyKeyRepository {
  find(scope: string, key: string): Promise<IdempotencyKeyRecord | null>;
  save(record: Omit<IdempotencyKeyRecord, 'createdAt'>): Promise<IdempotencyKeyRecord>;
}

export interface OutboxEventRepository {
  append(
    event: Omit<OutboxEventRecord, 'id' | 'status' | 'attempts' | 'lastError' | 'processedAt' | 'createdAt'>,
    session?: DbSession
  ): Promise<OutboxEventRecord>;
  listByOrganization(
    organizationId: string,
    limit?: number
  ): Promise<OutboxEventRecord[]>;
}

export interface DeliveryAssignmentRepository {
  findByOrgAndId(
    organizationId: string,
    assignmentId: string,
    session?: DbSession
  ): Promise<DeliveryAssignmentRecord | null>;
  findActiveOfferedByDelivery(
    organizationId: string,
    deliveryId: string,
    session?: DbSession
  ): Promise<DeliveryAssignmentRecord | null>;
  findActiveAcceptedByDelivery(
    organizationId: string,
    deliveryId: string,
    session?: DbSession
  ): Promise<DeliveryAssignmentRecord | null>;
  findExpiredOffered(
    now: Date,
    limit?: number
  ): Promise<DeliveryAssignmentRecord[]>;
  listByDelivery(
    organizationId: string,
    deliveryId: string
  ): Promise<DeliveryAssignmentRecord[]>;
  listByDriver(
    organizationId: string,
    driverId: string,
    statuses?: AssignmentStatus[]
  ): Promise<DeliveryAssignmentRecord[]>;
  listOfferedByOrganization(
    organizationId: string
  ): Promise<DeliveryAssignmentRecord[]>;
  create(
    data: Omit<DeliveryAssignmentRecord, 'id' | 'createdAt' | 'updatedAt'>,
    session?: DbSession
  ): Promise<DeliveryAssignmentRecord>;
  transitionStatus(params: {
    organizationId: string;
    assignmentId: string;
    expectedStatus: AssignmentStatus;
    toStatus: AssignmentStatus;
    respondedAt?: Date | null;
    rejectionReason?: string | null;
    session?: DbSession;
  }): Promise<DeliveryAssignmentRecord | null>;
}

export interface LocationHistoryRepository {
  append(
    data: Omit<LocationHistoryRecord, 'id' | 'createdAt'>,
    session?: DbSession
  ): Promise<LocationHistoryRecord>;
  listByDelivery(
    organizationId: string,
    deliveryId: string,
    limit?: number
  ): Promise<LocationHistoryRecord[]>;
  listRecentByDeliveryPublic(
    deliveryId: string,
    limit?: number
  ): Promise<LocationHistoryRecord[]>;
  findLatestByDriver(
    organizationId: string,
    driverId: string
  ): Promise<LocationHistoryRecord | null>;
}

export interface DeliveryProofRecord {
  id: string;
  organizationId: string;
  deliveryId: string;
  driverId: string;
  otpHash: string;
  otpSalt: string;
  otpCiphertext: string | null;
  otpExpiresAt: Date;
  otpAttempts: number;
  otpVerifiedAt: Date | null;
  isOverridden: boolean;
  overrideByUserId: string | null;
  overrideReason: string | null;
  photoUrl: string | null;
  photoKey: string | null;
  photoMimeType: string | null;
  signatureUrl: string | null;
  signatureKey: string | null;
  signatureMimeType: string | null;
  verifiedLocation: GeoPoint | null;
  dropoffDistanceMeters: number | null;
  failureReason: FailureReasonCode | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface DeliveryProofRepository {
  findByDeliveryId(
    organizationId: string,
    deliveryId: string,
    opts?: { includeSecrets?: boolean; session?: DbSession }
  ): Promise<DeliveryProofRecord | null>;
  upsertForDelivery(
    data: Omit<DeliveryProofRecord, 'id' | 'createdAt' | 'updatedAt'>,
    session?: DbSession
  ): Promise<DeliveryProofRecord>;
  updateByDeliveryId(
    organizationId: string,
    deliveryId: string,
    patch: Partial<
      Omit<DeliveryProofRecord, 'id' | 'organizationId' | 'deliveryId' | 'createdAt' | 'updatedAt'>
    >,
    session?: DbSession
  ): Promise<DeliveryProofRecord | null>;
  incrementOtpAttempts(
    organizationId: string,
    deliveryId: string,
    session?: DbSession
  ): Promise<DeliveryProofRecord | null>;
}

export type _DeliveryRatingUnused = DeliveryRating;

export interface Phase2Repositories {
  users: UserRepository;
  refreshTokens: RefreshTokenRepository;
  passwordResetTokens: PasswordResetTokenRepository;
  organizations: OrganizationRepository;
  subscriptions: SubscriptionRepository;
  memberships: MembershipRepository;
  auditLogs: AuditLogRepository;
  hubs: HubRepository;
  zones: DeliveryZoneRepository;
  vehicles: VehicleRepository;
  drivers: DriverRepository;
  deliveries: DeliveryRepository;
  apiKeys: ApiKeyRepository;
  idempotencyKeys: IdempotencyKeyRepository;
  outboxEvents: OutboxEventRepository;
  assignments: DeliveryAssignmentRepository;
  locationHistory: LocationHistoryRepository;
  proofs: DeliveryProofRepository;
  runInTransaction<T>(fn: (session?: DbSession) => Promise<T>): Promise<T>;
}
