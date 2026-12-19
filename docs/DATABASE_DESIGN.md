# DispatchOS — Database Design (MongoDB + Mongoose)

## 1. Design Conventions

1. **Database Engine:** MongoDB 7 configured as a single-node Replica Set (`rs0`) in local Docker (`docker/mongo-init.js`) so multi-document ACID transactions (`session.withTransaction`) work identically in local development and production.
2. **Timestamps:** Every schema enables `{ timestamps: true }` (`createdAt`, `updatedAt`).
3. **Monetary Values:** All currency amounts are stored as **integers in minor units** (e.g., `paise` for INR, `cents` for USD — `amountMinor`, `baseFeeMinor`, `totalMinor`) to eliminate floating-point rounding bugs.
4. **Geospatial Fields:** All coordinates use GeoJSON (`Point` or `Polygon`) in `[longitude, latitude]` order with `2dsphere` indexes.
5. **Multi-Tenant Isolation:** Every tenant-owned collection carries `organizationId: ObjectId` (indexed as the leading field of compound indexes). Repositories require `organizationId` (and `hubId` for hub-scoped roles) on every query.

---

## 2. Entity Relationship Overview

```mermaid
erDiagram
    ORGANIZATION ||--o{ MEMBERSHIP : has
    USER ||--o{ MEMBERSHIP : holds
    ORGANIZATION ||--o{ API_KEY : owns
    PLAN ||--o{ SUBSCRIPTION : governs
    ORGANIZATION ||--|| SUBSCRIPTION : subscribes
    SUBSCRIPTION ||--o{ PAYMENT : records
    PAYMENT ||--o| INVOICE : generates
    ORGANIZATION ||--o{ HUB : operates
    HUB ||--o{ DELIVERY_ZONE : serves
    ORGANIZATION ||--o{ VEHICLE : owns
    ORGANIZATION ||--o{ DRIVER : employs
    HUB ||--o{ DRIVER : bases
    VEHICLE ||--o| DRIVER : assigned_to
    ORGANIZATION ||--o{ DELIVERY : processes
    HUB ||--o{ DELIVERY : originates
    DELIVERY_ZONE ||--o{ DELIVERY : prices
    DELIVERY ||--o{ DELIVERY_ASSIGNMENT : offers
    DRIVER ||--o{ DELIVERY_ASSIGNMENT : receives
    DELIVERY ||--o| DELIVERY_PROOF : verified_by
    DRIVER ||--o{ LOCATION_HISTORY : emits
```

---

## 3. Collection Schemas & Indexes (21 Collections)

### 1. `users`
- **Fields:** `_id`, `firstName` (string), `lastName` (string), `email` (string), `normalizedEmail` (string, lowercase, trimmed), `passwordHash` (string, `select: false`, Argon2id), `globalRole` (`'USER' | 'SUPER_ADMIN'`), `phoneNumber` (string), `avatarUrl` (string | null), `isEmailVerified` (boolean), `isActive` (boolean), `lastLoginAt` (Date | null), `passwordChangedAt` (Date | null), `savedAddresses` (`[{ label, address, location: GeoJSON Point }]`), `createdAt`, `updatedAt`
- **Indexes:** `{ normalizedEmail: 1 }` (unique), `{ globalRole: 1, isActive: 1 }`

### 2. `refreshTokens`
- **Fields:** `_id`, `userId` (`ObjectId -> users`), `tokenHash` (SHA-256 string), `familyId` (UUID string), `replacedByTokenHash` (string | null), `expiresAt` (Date), `revokedAt` (Date | null), `ipAddress` (string), `userAgent` (string), `createdAt`
- **Indexes:** `{ tokenHash: 1 }` (unique), `{ familyId: 1 }`, `{ userId: 1, revokedAt: 1 }`, `{ expiresAt: 1 }` (TTL `expireAfterSeconds: 0`)

### 2b. `passwordResetTokens` (Phase 2)
- **Fields:** `_id`, `userId` (`ObjectId -> users`), `tokenHash` (SHA-256 string), `expiresAt` (Date), `usedAt` (Date | null), `createdAt`
- **Indexes:** `{ tokenHash: 1 }` (unique), `{ userId: 1, usedAt: 1 }`, `{ expiresAt: 1 }` (TTL `expireAfterSeconds: 0`)

### 3. `organizations`
- **Fields:** `_id`, `name` (string), `slug` (string, lowercase), `organizationType` (`'LOGISTICS' | 'COMMERCE' | 'PHARMACY' | 'FOOD_DELIVERY' | 'COURIER' | 'OTHER'`), `ownerId` (`ObjectId -> users`), `status` (`'PENDING' | 'ACTIVE' | 'SUSPENDED'`), `contactEmail`, `phoneNumber`, `address`, `timezone`, `currency`, `settings` (`{ currency, timezone, operatingHours: { open, close }, requirePhotoPod, requireOtpPod }`), `createdAt`, `updatedAt`
- **Indexes:** `{ slug: 1 }` (unique), `{ status: 1, createdAt: -1 }`, `{ ownerId: 1 }`
- **Note:** Subscription plan and usage live exclusively in `subscriptions` (no duplicate `currentPlanId` on `organizations`).

### 4. `memberships`
- **Fields:** `_id`, `organizationId` (`ObjectId -> organizations`), `userId` (`ObjectId | null -> users`), `role` (`'BUSINESS_OWNER' | 'BUSINESS_ADMIN' | 'HUB_MANAGER' | 'DISPATCHER' | 'DELIVERY_PARTNER' | 'CUSTOMER'`), `hubIds` (`ObjectId[] -> hubs`), `status` (`'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'REVOKED'`), `invitedBy` (`ObjectId | null`), `inviteEmail` (string | null), `inviteTokenHash` (string | null), `inviteExpiresAt` (Date | null), `joinedAt` (Date | null), `createdAt`, `updatedAt`
- **Indexes:** `{ organizationId: 1, userId: 1 }` (unique, partial `userId: { $type: 'objectId' }`), `{ organizationId: 1, inviteEmail: 1 }` (unique, partial `status: 'INVITED'`), `{ inviteTokenHash: 1 }` (unique, partial `$type: 'string'`), `{ organizationId: 1, role: 1, status: 1 }`, `{ userId: 1, status: 1 }`

### 5. `apiKeys`
- **Fields:** `_id`, `organizationId`, `name` (string), `keyPrefix` (string, e.g., `dsk_live_ab12`), `keyHash` (SHA-256 string), `scopes` (`string[]`), `webhookUrl` (string | null), `webhookSecretEncrypted` (string | null), `lastUsedAt` (Date | null), `revokedAt` (Date | null), `createdAt`, `updatedAt`
- **Indexes:** `{ keyHash: 1 }` (unique), `{ organizationId: 1, revokedAt: 1 }`

### 6. `plans`
- **Fields:** `_id`, `code` (`'FREE' | 'STARTER' | 'PROFESSIONAL' | 'ENTERPRISE'`), `name` (string), `monthlyPriceMinor` (number), `annualPriceMinor` (number), `currency` (string), `limits` (`{ maxHubs: number, maxDrivers: number, maxMembers: number, maxMonthlyDeliveries: number, autoDispatchEnabled: boolean, apiAccessEnabled: boolean }`), `isActive` (boolean), `createdAt`, `updatedAt`
- **Indexes:** `{ code: 1 }` (unique), `{ isActive: 1 }`

### 7. `subscriptions`
- **Fields:** `_id`, `organizationId`, `planId` (`ObjectId -> plans`), `billingCycle` (`'MONTHLY' | 'ANNUAL'`), `status` (`'TRIALING' | 'ACTIVE' | 'PAST_DUE' | 'CANCELLED' | 'EXPIRED'`), `currentPeriodStart` (Date), `currentPeriodEnd` (Date), `usageThisPeriod` (`{ deliveriesCount: number }`), `cancelAtPeriodEnd` (boolean), `createdAt`, `updatedAt`
- **Indexes:** `{ organizationId: 1 }` (unique), `{ status: 1, currentPeriodEnd: 1 }`

### 8. `payments`
- **Fields:** `_id`, `organizationId`, `subscriptionId`, `provider` (`'SANDBOX' | 'RAZORPAY' | 'STRIPE'`), `providerOrderId` (string), `providerPaymentId` (string | null), `amountMinor` (number), `currency` (string), `status` (`'PENDING' | 'AUTHORIZED' | 'PAID' | 'FAILED' | 'REFUNDED'`), `rawEventId` (string | null), `metadata` (object), `createdAt`, `updatedAt`
- **Indexes:** `{ providerOrderId: 1 }` (unique), `{ organizationId: 1, createdAt: -1 }`, `{ provider: 1, rawEventId: 1 }` (unique, `partialFilterExpression: { rawEventId: { $type: 'string' } }`)

### 9. `invoices`
- **Fields:** `_id`, `organizationId`, `subscriptionId`, `paymentId`, `invoiceNumber` (string), `lineItems` (`[{ description, quantity, unitPriceMinor, totalMinor }]`), `totalMinor` (number), `currency` (string), `issuedAt` (Date), `status` (`'PAID' | 'VOID' | 'OPEN'`), `createdAt`, `updatedAt`
- **Indexes:** `{ invoiceNumber: 1 }` (unique), `{ organizationId: 1, issuedAt: -1 }`

### 10. `hubs`
- **Fields:** `_id`, `organizationId`, `name` (string), `code` (string), `address` (string), `location` (GeoJSON `Point`), `serviceRadiusKm` (number), `isActive` (boolean), `createdAt`, `updatedAt`
- **Indexes:** `{ organizationId: 1, code: 1 }` (unique), `{ location: '2dsphere' }`, `{ organizationId: 1, isActive: 1 }`

### 11. `deliveryZones`
- **Fields:** `_id`, `organizationId`, `hubId` (`ObjectId -> hubs`), `name` (string), `geometry` (GeoJSON `Polygon`), `baseFeeMinor` (number), `perKmFeeMinor` (number), `slaMinutes` (number), `isActive` (boolean), `createdAt`, `updatedAt`
- **Indexes:** `{ geometry: '2dsphere' }`, `{ organizationId: 1, hubId: 1, isActive: 1 }`

### 12. `vehicles`
- **Fields:** `_id`, `organizationId`, `plateNumber` (string), `type` (`'BIKE' | 'SCOOTER' | 'CAR' | 'VAN'`), `maxWeightKg` (number), `maxVolumeLiters` (number), `status` (`'ACTIVE' | 'MAINTENANCE' | 'RETIRED'`), `createdAt`, `updatedAt`
- **Indexes:** `{ organizationId: 1, plateNumber: 1 }` (unique), `{ organizationId: 1, status: 1 }`

### 13. `drivers`
- **Fields:** `_id`, `organizationId`, `userId` (`ObjectId -> users`), `hubId` (`ObjectId -> hubs`), `vehicleId` (`ObjectId | null -> vehicles`), `isVerified` (boolean), `availabilityStatus` (`'OFFLINE' | 'AVAILABLE' | 'ON_BREAK'`), `currentLocation` (GeoJSON `Point`), `lastLocationAt` (Date | null), `activeDeliveryCount` (number, default 0), `pendingOfferCount` (number, default 0), `maxConcurrentDeliveries` (number, default 2), `reliabilityScore` (number, `0..1`, default `1.0`), `totalDeliveries` (number, default 0), `createdAt`, `updatedAt`
- **Indexes:** `{ organizationId: 1, userId: 1 }` (unique), `{ currentLocation: '2dsphere' }`, `{ organizationId: 1, availabilityStatus: 1, isVerified: 1, hubId: 1 }`

### 14. `deliveries`
- **Fields:**
  - `_id`, `organizationId`, `hubId`, `zoneId` (`ObjectId | null`), `customerId` (`ObjectId | null`), `trackingToken` (cryptographically random URL-safe string), `externalReferenceId` (string | null)
  - `pickup`: `{ address, contactName, contactPhone, location: GeoJSON Point }`
  - `dropoff`: `{ address, contactName, contactPhone, location: GeoJSON Point }`
  - `package`: `{ description, weightKg, priority: 'STANDARD' | 'EXPRESS' }`
  - `pricing`: `{ baseMinor, distanceMinor, totalMinor, currency, distanceKm, estimatedMinutes }`
  - `paymentMethod`: `'PREPAID' | 'COD'`
  - `paymentStatus`: `'PENDING' | 'AUTHORIZED' | 'PAID' | 'FAILED' | 'REFUNDED'`
  - `deliveryStatus`: `'CREATED' | 'QUEUED' | 'ASSIGNED' | 'PICKUP_EN_ROUTE' | 'PICKED_UP' | 'IN_TRANSIT' | 'ARRIVED' | 'DELIVERED' | 'CANCELLED' | 'FAILED' | 'RETURNED'`
  - `assignedDriverId`: `ObjectId | null -> drivers`
  - `slaDeadlineAt`: Date, `deliveredAt`: Date | null
  - `statusHistory`: `[{ from, to, actorId, actorRole, reason, timestamp }]`
  - `rating`: `{ score: number (1..5), comment: string, ratedAt: Date } | null`
  - `createdAt`, `updatedAt`
- **Indexes:** `{ trackingToken: 1 }` (unique), `{ organizationId: 1, externalReferenceId: 1 }` (unique, `partialFilterExpression: { externalReferenceId: { $type: 'string' } }`), `{ organizationId: 1, deliveryStatus: 1, createdAt: -1 }`, `{ organizationId: 1, hubId: 1, deliveryStatus: 1, createdAt: -1 }`, `{ organizationId: 1, assignedDriverId: 1, deliveryStatus: 1 }`, `{ organizationId: 1, customerId: 1, createdAt: -1 }`, `{ customerId: 1, createdAt: -1 }`, `{ organizationId: 1, createdAt: -1 }`

### 15. `deliveryAssignments`
- **Fields:** `_id`, `organizationId`, `deliveryId` (`ObjectId -> deliveries`), `driverId` (`ObjectId -> drivers`), `assignedBy` (`'AUTO' | 'MANUAL'`), `assignedByUserId` (`ObjectId | null`), `scoreBreakdown` (`{ proximity, workload, capacity, zone, reliability, total } | null`), `status` (`'OFFERED' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED' | 'CANCELLED' | 'COMPLETED'`), `attemptNumber` (number), `offeredAt` (Date), `expiresAt` (Date), `respondedAt` (Date | null), `rejectionReason` (string | null), `createdAt`, `updatedAt`
- **Indexes:** `{ organizationId: 1, deliveryId: 1, status: 1 }`, `{ organizationId: 1, driverId: 1, status: 1, expiresAt: 1 }`, `{ deliveryId: 1 }` (unique, `partialFilterExpression: { status: 'OFFERED' }`), `{ deliveryId: 1 }` (unique, `partialFilterExpression: { status: 'ACCEPTED' }`)

### 16. `locationHistory`
- **Fields:** `_id`, `organizationId`, `driverId`, `deliveryId` (`ObjectId | null`), `location` (GeoJSON `Point`), `speedKmh` (number), `heading` (number), `isAnomaly` (boolean), `recordedAt` (Date)
- **Indexes:** `{ organizationId: 1, driverId: 1, recordedAt: -1 }`, `{ organizationId: 1, deliveryId: 1, recordedAt: 1 }`, `{ recordedAt: 1 }` (TTL `expireAfterSeconds: 2592000` — 30 days)

### 17. `deliveryProofs`
- **Fields:** `_id`, `organizationId`, `deliveryId` (`ObjectId -> deliveries`), `driverId` (`ObjectId -> drivers`), `otpHash` (string), `otpSalt` (string), `otpCiphertext` (string | null — AES-256-GCM encrypted copy for authenticated customer view, cleared upon verification or expiry), `otpExpiresAt` (Date), `otpAttempts` (number, default 0), `otpVerifiedAt` (Date | null), `overrideByUserId` (`ObjectId | null`), `overrideReason` (string | null), `photoUrl` (string | null), `signatureUrl` (string | null), `verifiedLocation` (GeoJSON `Point` | null), `dropoffDistanceMeters` (number | null), `failureReason` (`'CUSTOMER_UNAVAILABLE' | 'WRONG_ADDRESS' | 'REFUSED' | 'DAMAGED' | 'OTHER' | null`), `notes` (string | null), `createdAt`, `updatedAt`
- **Indexes:** `{ organizationId: 1, deliveryId: 1 }` (unique), `{ deliveryId: 1 }` (unique), `{ organizationId: 1, driverId: 1 }`

### 18. `notifications`
- **Fields:** `_id`, `organizationId` (`ObjectId | null`), `userId` (`ObjectId -> users`), `channel` (`'IN_APP' | 'EMAIL'`), `type` (string), `title` (string), `body` (string), `metadata` (object), `readAt` (Date | null), `createdAt`
- **Indexes:** `{ userId: 1, readAt: 1, createdAt: -1 }`, `{ organizationId: 1, userId: 1, createdAt: -1 }`

### 19. `auditLogs` (Append-Only Immutable)
- **Fields:** `_id`, `actorUserId` (`ObjectId | null`), `organizationId` (`ObjectId | null`), `actorRole` (string), `action` (string, e.g., `'AUTH_TOKEN_REUSE' | 'MEMBER_ROLE_UPDATED' | 'ORG_SUSPENDED' | 'ORG_ACTIVATED'`), `resourceType` (string), `resourceId` (string), `metadata` (object), `ipAddress` (string), `userAgent` (string), `requestId` (string), `createdAt`
- **Indexes:** `{ organizationId: 1, createdAt: -1 }`, `{ action: 1, createdAt: -1 }`, `{ actorUserId: 1, createdAt: -1 }`
- **Immutability:** Mongoose pre-hooks reject `updateOne`, `updateMany`, `findOneAndUpdate`, `deleteOne`, `deleteMany`, and `findOneAndDelete`.

### 20. `idempotencyKeys`
- **Fields:** `_id`, `scope` (string, e.g., `'webhook:payments'` or `'api:{orgId}'`), `key` (string), `requestHash` (string), `responseStatus` (number), `responseBody` (object), `expiresAt` (Date — absolute UTC expiration timestamp), `createdAt`
- **Indexes:** `{ scope: 1, key: 1 }` (unique), `{ expiresAt: 1 }` (TTL `expireAfterSeconds: 0`)

### 21. `outboxEvents`
- **Fields:** `_id`, `organizationId` (`ObjectId | null`), `eventType` (string), `aggregateType` (string), `aggregateId` (string), `payload` (object), `status` (`'PENDING' | 'PROCESSED' | 'FAILED'`), `attempts` (number), `lastError` (string | null), `processedAt` (Date | null), `createdAt`
- **Indexes:** `{ status: 1, createdAt: 1 }`, `{ organizationId: 1, createdAt: -1 }`

---

## 4. Authoritative Data Ownership Matrix (Single Source of Truth)

| Domain Concept | Authoritative Collection / Field | Rules & Non-Duplication Guarantee |
| :--- | :--- | :--- |
| **Organization Subscription Plan** | `subscriptions` (`planId`, `status`, `currentPeriodStart`, `currentPeriodEnd`, `usageThisPeriod`) | `organizations` holds **no** `currentPlanId`. A `FREE` subscription is created atomically with every new organization. |
| **Delivery's Current Assigned Driver** | `deliveries.assignedDriverId` | Set atomically only when `deliveryStatus` enters `ASSIGNED` (via driver accept or manual assign). Remains `null` while an offer is `OFFERED` and delivery is `QUEUED`. |
| **Delivery Assignment History** | `deliveryAssignments` | Sole record of all `OFFERED`, `ACCEPTED`, `REJECTED`, `EXPIRED`, `CANCELLED`, and `COMPLETED` attempts plus scoring breakdowns. Not duplicated inside `deliveries`. |
| **Customer-to-Organization Association** | `memberships` (`role: 'CUSTOMER'`, `status: 'ACTIVE'`) + `deliveries.customerId` | Customers gain an active `CUSTOMER` membership per organization they register/book with (unique `(organizationId, userId)`). |
| **Driver Onboarding & Org Association** | `memberships` (`role: 'DELIVERY_PARTNER'`) for auth/RBAC + `drivers` for operational fleet profile | Created together in one MongoDB transaction. Revoking `Membership` immediately blocks auth; `drivers` owns hub, vehicle, availability, capacity, and reliability. |
| **Super Admin Authorization** | `users.globalRole === 'SUPER_ADMIN'` (with `users.status === 'ACTIVE'`) | Platform-wide control lives strictly on `users.globalRole`, independent of tenant `memberships`. Super Admins cannot mutate tenant data without an explicit `Membership`. |
