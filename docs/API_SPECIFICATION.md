# DispatchOS — API & Real-Time Specification (`/api/v1`)

## 1. Global Conventions

### 1.1 Standard Response Envelope
Every REST endpoint returns this JSON structure:
```json
{
  "success": true,
  "message": "Deliveries retrieved successfully",
  "data": {},
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 100,
    "requestId": "7d14d0c2-9f4e-4d5a-b73e-9a21f1c0b3c1"
  }
}
```
Error responses follow the same shape with `success: false`, `error: { code, details }`, and `meta.requestId`.

### 1.2 Headers & Versioning
- **Base Path:** `/api/v1`
- **Documentation:** Swagger UI served at `/api/docs` (OpenAPI 3.1 JSON at `/api/docs.json`)
- **Correlation:** Client may pass `x-request-id`; server generates UUID if absent and echoes it in response header + `meta.requestId`.
- **Auth & Browser Security:**
  - Access JWT (`15m`) sent via `Authorization: Bearer <accessToken>` (kept in memory only in the SPA, never `localStorage`).
  - Rotating Refresh Token (`7d`) stored in `HttpOnly`, `SameSite=Lax` (or `SameSite=None; Secure` in cross-site prod) cookie `dispatchos_refresh` strictly scoped to `Path=/api/v1/auth`.
  - Refresh/logout endpoints enforce `CORS` allowlist + `Origin` validation + custom `x-dispatchos-csrf: 1` header.
- **Integrations:** `x-api-key: <tenant_api_key>` + `idempotency-key: <unique_key>`.

---

## 2. REST Endpoints by Module

### 2.1 Health & Readiness
| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Public | Process liveness check |
| `GET` | `/api/v1/ready` | Public | Readiness check verifying MongoDB (`rs0`) ping and Redis `PING` |

### 2.2 Authentication (`/auth`)
| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register` | Public (Rate-limited) | Register user (Customer, Driver, or Business Owner + initial Org) |
| `POST` | `/api/v1/auth/login` | Public (Rate-limited) | Authenticate, issue Access JWT + `HttpOnly` Refresh Cookie |
| `POST` | `/api/v1/auth/refresh` | Cookie (`dispatchos_refresh`) + CSRF Header | Rotate refresh token; triggers family revocation on token reuse |
| `POST` | `/api/v1/auth/logout` | Cookie / Auth + CSRF Header | Revoke current refresh token family and clear cookie |
| `POST` | `/api/v1/auth/logout-all` | Authenticated | Revoke all refresh token families for current user and clear cookie |
| `POST` | `/api/v1/auth/forgot-password` | Public (Rate-limited) | Enqueue password reset email (Mailpit in dev) |
| `POST` | `/api/v1/auth/reset-password` | Public | Verify reset token and update Argon2/bcrypt password hash |
| `GET` | `/api/v1/auth/me` | Authenticated | Return user profile, active organization context, and permissions |
| `POST` | `/api/v1/auth/switch-org` | Authenticated | Switch active `organizationId` (verified against `Membership`) |

### 2.3 Super Admin Platform (`/platform`)
| Method | Path | Canonical Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/platform/organizations` | `platform.manage` | List/filter all organizations with plan & usage metrics |
| `PATCH` | `/api/v1/platform/organizations/:id` | `platform.manage` | Approve, activate, or suspend organization (logged to `AuditLog`) |
| `GET` | `/api/v1/platform/plans` | `platform.manage` | List all SaaS plans including inactive/custom plans |
| `POST` | `/api/v1/platform/plans` | `platform.manage` | Create SaaS plan |
| `PATCH` | `/api/v1/platform/plans/:id` | `platform.manage` | Update plan limits and minor-unit pricing |
| `GET` | `/api/v1/platform/analytics` | `platform.manage` | Platform KPIs (MRR, active orgs, deliveries, drivers, failure rate) |
| `GET` | `/api/v1/platform/audit-logs` | `platform.manage` | Query immutable security audit logs |
| `GET` | `/api/v1/platform/health` | `platform.manage` | Mongo, Redis, BullMQ queue depths, Socket.IO connection telemetry |

### 2.4 Organizations, Team & API Keys (`/organizations`)
| Method | Path | Permission | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/organizations` | Authenticated | Create new tenant organization + default `FREE` subscription |
| `GET` | `/api/v1/organizations/current` | `org.read` | Fetch active organization settings & branding |
| `PATCH` | `/api/v1/organizations/current` | `org.write` | Update settings (timezone, currency, POD policies) |
| `GET` | `/api/v1/organizations/members` | `members.read` | List tenant memberships & roles |
| `POST` | `/api/v1/organizations/members/invite` | `members.write` | Invite staff member with role & optional `hubIds` (stored as hashed single-use token) |
| `POST` | `/api/v1/organizations/invitations/accept` | Authenticated | Accept invitation after verifying email identity matches `inviteEmail` |
| `PATCH` | `/api/v1/organizations/members/:id/role` | `members.write` | Change role or hub assignments (tenant-scoped, privilege-escalation guarded, audited) |
| `DELETE` | `/api/v1/organizations/members/:id` | `members.write` | Revoke membership |
| `GET` | `/api/v1/organizations/api-keys` | `apikeys.manage` | List active API keys (prefix only) & outbound webhook config |
| `POST` | `/api/v1/organizations/api-keys` | `apikeys.manage` | Generate tenant API key + webhook HMAC secret (plaintext shown once) |
| `DELETE` | `/api/v1/organizations/api-keys/:id` | `apikeys.manage` | Revoke API key |

### 2.5 Billing, Plans & Webhooks (`/plans`, `/subscriptions`, `/webhooks`)
| Method | Path | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/plans` | Public / Auth | List active public SaaS plans |
| `GET` | `/api/v1/subscriptions/current` | `billing.read` | Current plan, billing cycle, and live usage meters |
| `POST` | `/api/v1/subscriptions/checkout` | `billing.manage` | Create checkout session via `PaymentGateway` adapter |
| `POST` | `/api/v1/subscriptions/cancel` | `billing.manage` | Schedule cancellation at period end |
| `GET` | `/api/v1/subscriptions/invoices` | `billing.read` | List tenant invoices |
| `POST` | `/api/v1/sandbox-pay/complete` | Authenticated (Dev/Sandbox) | Simulate user checkout confirmation; fires signed webhook |
| `POST` | `/api/v1/webhooks/payments` | HMAC Signature | Verify HMAC-SHA256 signature + idempotency; activate plan & issue invoice |

### 2.6 Hubs & Geofenced Delivery Zones (`/hubs`, `/zones`)
| Method | Path | Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/hubs` | `hubs.read` | List tenant hubs (hub-scoped for `HUB_MANAGER`) |
| `POST` | `/api/v1/hubs` | `hubs.write` + `planLimit('hubs')` | Create hub with GeoJSON `Point` |
| `PATCH` | `/api/v1/hubs/:id` | `hubs.write` | Update hub details or service radius |
| `GET` | `/api/v1/zones` | `zones.read` | List geofenced delivery zones |
| `POST` | `/api/v1/zones` | `zones.write` | Create GeoJSON `Polygon` zone with pricing & SLA minutes |
| `PATCH` | `/api/v1/zones/:id` | `zones.write` | Update zone polygon or fees |
| `GET` | `/api/v1/zones/lookup?lat=&lng=` | `zones.read` | Point-in-polygon geofence lookup (MongoDB `$geoIntersects` / ray-casting) |
| `DELETE` | `/api/v1/zones/:id` | `zones.write` | Soft-disable delivery zone (`isActive: false`) |

### 2.7 Vehicles & Drivers (`/vehicles`, `/drivers`)
| Method | Path | Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/vehicles` | `drivers.read` | List tenant vehicles |
| `POST` | `/api/v1/vehicles` | `drivers.manage` | Register vehicle (`BIKE`, `SCOOTER`, `CAR`, `VAN`) |
| `PATCH` | `/api/v1/vehicles/:id` | `drivers.manage` | Update capacity or maintenance status |
| `GET` | `/api/v1/drivers` | `drivers.read` | List drivers + live Redis availability/location summary |
| `POST` | `/api/v1/drivers` | `drivers.manage` + `planLimit('drivers')` | Onboard driver profile linked to existing `DELIVERY_PARTNER` member, hub, and vehicle |
| `POST` | `/api/v1/drivers/onboard` | `drivers.manage` + `planLimit('drivers')` | Atomically create new `User` + `Membership` (`DELIVERY_PARTNER`) + `Driver` (+ setup email if no password) |
| `PATCH` | `/api/v1/drivers/:id` | `drivers.manage` | Verify driver, reassign hub/vehicle, adjust capacity |
| `PATCH` | `/api/v1/drivers/:id/membership-status` | `drivers.manage` | Suspend, reactivate, or revoke driver membership (forces `OFFLINE` on non-ACTIVE) |
| `GET` | `/api/v1/drivers/me` | `drivers.self.manage` | Fetch authenticated driver's fleet profile |
| `PATCH` | `/api/v1/drivers/me/availability` | `drivers.self.manage` | Toggle `OFFLINE` / `AVAILABLE` / `ON_BREAK` (requires verified profile for `AVAILABLE`) |
| `GET` | `/api/v1/drivers/me/assignments` | `drivers.self.manage` | Fetch pending offers and active/past assigned jobs |
| `GET` | `/api/v1/drivers/me/earnings` | `drivers.self.manage` | Summary of completed deliveries, COD collected, reliability |

### 2.8 Deliveries, Customer Booking & External Integrations
| Method | Path | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/deliveries/organizations/public` | Public | Safe list of active delivery provider slugs for Customer Booking Portal |
| `GET` | `/api/v1/deliveries/customer/mine` | Authenticated | Customer's own orders across providers |
| `POST` | `/api/v1/deliveries/customer/book` | Authenticated | Customer booking by `organizationSlug` (auto-creates `CUSTOMER` membership) |
| `POST` | `/api/v1/deliveries/customer/:id/cancel` | Authenticated (Owner) | Cancel eligible customer order (`CREATED`/`QUEUED`/`ASSIGNED`) |
| `GET` | `/api/v1/geocode/search?q=` & `/reverse?lat=&lng=` | Authenticated | Backend Nominatim geocoding proxy (24h cached) |
| `GET` | `/api/v1/deliveries` | `deliveries.read` | Paginated search/filter (strictly scoped by org/hub/driver/customer) |
| `POST` | `/api/v1/deliveries` | `deliveries.create` + `planLimit('monthlyDeliveries')` | Create delivery job (Business dashboard or Customer booking) |
| `POST` | `/api/v1/deliveries/quote` | Authenticated | Calculate OSRM/Haversine distance, ETA, and zone fee breakdown |
| `POST` | `/api/v1/deliveries/bulk-csv` | `deliveries.create` + `planLimit('monthlyDeliveries')` | Parse & validate CSV upload and create batch jobs |
| `GET` | `/api/v1/deliveries/:id` | `deliveries.read` (Scoped) | Full delivery detail + `statusHistory` + proof metadata (never includes raw OTP) |
| `GET` | `/api/v1/deliveries/:id/otp` | `deliveries.read` (Customer Owner Only, Rate-limited) | Retrieve delivery OTP for authenticated owning `CUSTOMER` on active deliveries |
| `POST` | `/api/v1/deliveries/:id/cancel` | `deliveries.cancel` (Scoped) | Cancel if in `CREATED`, `QUEUED`, or `ASSIGNED` |
| `POST` | `/api/v1/deliveries/:id/rate` | `deliveries.rate` (Customer Owner) | Submit 1–5 star rating after `DELIVERED` |
| `GET` | `/api/v1/track/:trackingToken` | Public (Token-scoped) | Non-sensitive live tracking DTO + masked driver/vehicle info (**NO OTP, NO PII**) |
| `GET` | `/api/v1/track/:trackingToken/route` | Public (Token-scoped) | Cached OSRM/interpolated route polyline, breadcrumb trail & sanitized live rider position (**NO internal IDs**) |
| `POST` | `/api/v1/integrations/deliveries` | `x-api-key` + `idempotency-key` | External merchant/ERP order ingestion |

### 2.9 Dispatch Engine (`/dispatch`)
| Method | Path | Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/dispatch/queue` | `dispatch.read` | Unassigned `QUEUED` deliveries + active 45s offers + tenant/hub driver roster |
| `GET` | `/api/v1/dispatch/deliveries/:deliveryId/candidates` | `dispatch.read` | Deterministically scored & ranked candidate drivers (`D/W/C/Z/R` breakdown) |
| `POST` | `/api/v1/dispatch/assign` | `dispatch.assign` | Manual assignment or reassignment override (audited); transitions `QUEUED -> ASSIGNED` |
| `POST` | `/api/v1/dispatch/auto-assign` | `dispatch.assign` + `planLimit('autoDispatch')` | Score candidates, acquire distributed lock, create 45s `OFFERED` assignment while delivery remains `QUEUED` |
| `POST` | `/api/v1/dispatch/offers/:assignmentId/accept` | `dispatch.offer.respond` (Assignee) | Accept `OFFERED` assignment atomically; sets assignment `ACCEPTED` and delivery `QUEUED -> ASSIGNED` |
| `POST` | `/api/v1/dispatch/offers/:assignmentId/reject` | `dispatch.offer.respond` (Assignee) | Reject with reason; assignment `REJECTED`, delivery stays `QUEUED`, cascades to next candidate |
| `GET` | `/api/v1/dispatch/drivers/me/assignments` | `drivers.self.manage` | Pending incoming offers, active deliveries & recent assignments (aliased at `GET /api/v1/drivers/me/assignments`) |

### 2.10 Tracking, Lifecycle Execution & Proof of Delivery (POD)
| Method | Path | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/tracking/location` | `tracking.location.write` (Rate-limited) | Ingest GPS ping, validate staleness/teleportation, update cache + throttled `locationHistory` + broadcast |
| `GET` | `/api/v1/tracking/deliveries/:deliveryId` | `tracking.read` (Scoped) | Latest driver coordinate, route polyline, ETA, recent trail (tenant/hub/driver/customer scoped) |
| `POST` | `/api/v1/deliveries/:id/status` | `deliveries.status.update` | Advance delivery state (`PICKUP_EN_ROUTE`, `PICKED_UP`, `IN_TRANSIT`, `ARRIVED`) |
| `POST` | `/api/v1/deliveries/:id/verify-otp` | `pod.submit` (Rate-limited) | Verify 6-digit OTP (max 5 attempts -> `423 OTP_LOCKED_MAX_ATTEMPTS`; expired -> `410 OTP_EXPIRED`) |
| `GET` | `/api/v1/deliveries/:id/proof` | Scoped Auth (Driver/Ops/Customer) | Fetch non-secret `DeliveryProofSummaryDto` (never exposes OTP hash/salt/ciphertext or storage key) |
| `GET` | `/api/v1/deliveries/:id/proof/files/:kind` | Scoped Auth (`kind`: `photo` \| `signature`) | Stream stored POD image with `X-Content-Type-Options: nosniff` |
| `POST` | `/api/v1/deliveries/:id/proof` | `pod.submit` (route-scoped `8mb` JSON) | Upload base64 POD photo/signature (magic-byte JPEG/PNG/WebP check `<= 5 MB`) + GPS proximity/notes |
| `POST` | `/api/v1/deliveries/:id/complete` | `pod.submit` or `pod.override` | Finalize `ARRIVED -> DELIVERED` (verified OTP or audited `POD_OTP_OVERRIDE`; keeps `paymentStatus` independent) |
| `POST` | `/api/v1/deliveries/:id/fail` | `pod.submit` or `dispatch.assign` | Transition to `FAILED` with mandatory reason code & optional notes/location |
| `POST` | `/api/v1/deliveries/:id/payment/settle` | `deliveries.status.update` / `dispatch.assign` / assigned Driver (`COD -> PAID` only) | Independent `paymentStatus` settlement (`PENDING -> PAID \| FAILED`, `PAID -> REFUNDED`) |

### 2.11 Analytics & Notifications (`/analytics`, `/notifications`)
| Method | Path | Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/analytics/overview` | `analytics.read` | Volume, SLA %, avg pickup/delivery times, revenue/COD breakdown |
| `GET` | `/api/v1/analytics/drivers` | `analytics.read` | Driver leaderboard (completed, on-time %, rating, reliability) |
| `GET` | `/api/v1/analytics/sla` | `analytics.read` | Time-series SLA compliance & failure reason breakdown |
| `GET` | `/api/v1/analytics/export.csv` | `analytics.read` | Stream filtered deliveries/SLA CSV export |
| `GET` | `/api/v1/notifications` | `notifications.read` | List user's in-app notifications |
| `PATCH` | `/api/v1/notifications/:id/read` | `notifications.read` | Mark notification as read |

---

## 3. Socket.IO Real-Time Contract

- **Handshake Auth:** `socket.handshake.auth.token` (Access JWT) or `socket.handshake.auth.trackingToken` (public read-only tracking).
- **Authorized Rooms:**
  - `org:{organizationId}` — org-wide managers/admins
  - `org:{organizationId}:dispatch` — live fleet map & dispatch queue
  - `hub:{hubId}` — hub-scoped managers/dispatchers
  - `driver:{driverId}` — private channel for dispatch offers & assignments
  - `delivery:{deliveryId}` — authorized customer, assigned driver, or org dispatcher
- **Server -> Client Events:**
  - `delivery:created` (org/hub dispatch rooms only; non-sensitive summary)
  - `delivery:status-updated` (status transition metadata only — **never includes OTPs or POD secrets**)
  - `dispatch:offer` (sent only to `driver:{driverId}`: includes `assignmentId`, `delivery`, `expiresAt`)
  - `dispatch:offer-expired`
  - `dispatch:accepted`
  - `dispatch:rejected`
  - `dispatch:escalation` (when 3 auto-dispatch attempts fail)
  - `driver:location-updated` (`{ driverId, deliveryId, lat, lng, heading, speedKmh, etaMinutes, updatedAt }`)
  - `notification:new` (sent to user-scoped channel only; **never** pushed to public tracking sockets)
- **Client -> Server Events:**
  - `driver:ping` (`{ lat, lng, heading, speedKmh, timestamp }`) — requires authenticated `DELIVERY_PARTNER` socket
  - `tracking:subscribe` (`{ trackingToken }`) — joins read-only tracking stream (no OTP, no PII)
