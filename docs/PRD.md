# DispatchOS — Product Requirements Document (PRD v1.0)

**Document Version:** 1.6 (Updated after Phase 7 Completion — v0.7.0)  
**Status:** Active Implementation (Phases 0–7 Complete; Phases 8–10 Planned)  
**Tagline:** *One Platform. Every Delivery. Complete Operational Control.*  
**Category:** Multi-Tenant B2B Last-Mile Delivery, Fleet Dispatch & Live Tracking SaaS

---

## 1. Executive Summary & Product Vision

**DispatchOS** is a production-oriented, multi-tenant **Last-Mile Delivery & Fleet Dispatch SaaS** built end-to-end in **TypeScript** on a **100% free, open-source, zero-cost infrastructure stack**. It empowers delivery businesses, logistics operators, pharmacies, restaurants, and local commerce fleets to manage hubs, geofenced delivery zones, drivers, delivery intake, automated dispatch, real-time GPS tracking, verified proof of delivery (POD), and SLA analytics from one unified platform.

- **Zero-Cost Default (Redis-Free Mode):** DispatchOS runs out-of-the-box with `REDIS_ENABLED=false` on MongoDB Atlas M0 (or local `rs0`) + single-instance Express + static React SPA (Vercel/Netlify + Render free tier). Queue, cache, and lock interfaces (`apps/api/src/core/adapters/infra/`) allow plugging in Redis/BullMQ later for multi-instance horizontal scaling without rewriting domain logic.

---

## 2. Strategic Scope & Strict Guardrails

### 2.1 In Scope
- Multi-tenant SaaS workspace isolation (`Organization` + `Membership` + `Hub` scoping)
- 4 cohesive role-based web portals inside a single React + TypeScript application
- 3 delivery intake channels (Business Dashboard + CSV, Customer Booking Portal, External Merchant API)
- Intelligent scoring-based Auto-Dispatch + Manual Assignment & Reassignment with concurrency locks
- Real-time GPS fleet tracking, ETA calculation, and public customer live-tracking links
- Cryptographically verified Proof of Delivery (OTP, photo upload, digital signature, GPS proximity, failure workflows)
- Independent Delivery Lifecycle and Payment Settlement state machines (COD vs. Prepaid)
- Zero-cost SaaS subscription billing with usage-limit enforcement and HMAC-signed sandbox webhooks
- Operational SLA analytics, driver leaderboards, and CSV exports

### 2.2 Explicit Non-Goals (Strict Exclusion Guardrail)
DispatchOS is **strictly a Delivery Operations & Dispatch SaaS**, **NOT** an e-commerce storefront or warehouse management system (WMS). The following are **explicitly excluded**:
- Product catalogs, SKUs, categories, variants, or pricing menus
- Shopping carts or multi-item storefront checkouts
- Warehouse picking, packing, bin locations, or stock/inventory ledgers

---

## 3. Delivery Intake Channels

All delivery requests enter DispatchOS through exactly three intake channels:

1. **Business Operations Dashboard (`/app/deliveries`):**
   - Single point-to-point delivery creation form by `BUSINESS_OWNER`, `BUSINESS_ADMIN`, `HUB_MANAGER`, or `DISPATCHER`.
   - Bulk CSV import with row-level Zod validation, preview, and partial/atomic error reporting.
2. **Customer Booking Portal (`/customer/book`):**
   - Lightweight point-to-point pickup and drop-off booking form tied to a tenant's public slug/profile.
   - Interactive Leaflet address selection, package weight/priority input, transparent fee breakdown (via zone pricing + OSRM distance), and instant order placement.
3. **External Merchant API / Webhook (`POST /api/v1/integrations/deliveries`):**
   - Programmatic job ingestion for external e-commerce platforms, ERPs, or POS systems.
   - Authenticated via tenant-scoped API key (`x-api-key`) and protected against duplicates via `idempotency-key` + `externalReferenceId`.

---

## 4. User Personas & RBAC Roles

| Role | Scope | Primary Responsibilities |
| :--- | :--- | :--- |
| `SUPER_ADMIN` | Platform-wide | Approve/suspend organizations, manage SaaS plans & pricing, inspect platform revenue/ledger, monitor system health & audit logs. |
| `BUSINESS_OWNER` | Single Tenant (Full) | Full organization control, subscription/billing management, ownership transfer, team/hub/API key management. |
| `BUSINESS_ADMIN` | Single Tenant (Ops) | Manage hubs, geofenced zones, team RBAC, API keys, webhooks, drivers, deliveries, and analytics (cannot delete organization or billing plan). |
| `HUB_MANAGER` | Assigned Hub(s) Only | View and manage deliveries, local drivers, dispatch queue, and analytics strictly scoped to assigned `hubIds`. |
| `DISPATCHER` | Tenant / Assigned Hub | Monitor live fleet map, manage dispatch queue, trigger auto-dispatch, perform manual assignment/reassignment overrides, handle POD overrides. |
| `DELIVERY_PARTNER` | Self (Assigned Jobs) | Toggle availability, accept/reject timed dispatch offers, broadcast GPS, execute pickup/dropoff workflow, capture OTP/photo/signature POD. |
| `CUSTOMER` | Self (Own Orders) | Manage saved addresses, book point-to-point deliveries, view live tracking, access delivery OTP in authenticated portal, cancel eligible orders, submit 1–5 star ratings. |

---

## 5. Application Ecosystem (4 Portals in 1 React App)

All portals live inside `apps/web` with shared UI primitives, dark/light theme support, responsive layouts, and strict route guards.

### 5.1 Portal 1: Super Admin Portal (`/admin/*`)
- **Platform KPIs:** Total/active organizations, MRR/revenue, total deliveries, active drivers, global failure rate.
- **Organization Governance:** Approve pending organizations, activate/suspend tenants, inspect plan usage vs. limits.
- **SaaS Plan Manager:** Create/edit `FREE`, `STARTER`, `PROFESSIONAL`, and `ENTERPRISE` plans, pricing (in minor units), and feature/usage quotas.
- **Platform Ledger & Webhook Logs:** View platform-wide payments, invoices, and inbound payment webhook audit records.
- **System Health & Security Audit:** Live MongoDB, Redis, BullMQ queue depths, Socket.IO connection counts, and immutable `AuditLog` viewer.

### 5.2 Portal 2: Business & Operations Portal (`/app/*`)
- **Organization Settings:** Profile, branding slug, operating hours, currency, timezone, and POD policy toggles (`requirePhotoPod`, `requireOtpPod`).
- **Hubs & Geofenced Zones:** Create physical hubs (lat/lng, address, service radius) and draw/edit GeoJSON polygon zones on an interactive Leaflet map with per-zone base/per-km fees and SLA targets.
- **Team & RBAC:** Invite team members, assign roles and hub scopes, revoke memberships.
- **Developer Integrations:** Generate/revoke tenant API keys (`x-api-key`) and configure outbound status webhook URLs with HMAC-SHA256 signing secrets.
- **Deliveries Management:** Create jobs, bulk CSV upload, search/filter/paginate, inspect full immutable `statusHistory` timeline.
- **Live Dispatch Console (Signature Screen):** Split-screen Leaflet live fleet map + unassigned dispatch queue + live driver roster + 1-click Auto-Dispatch + Manual Assignment / Reassignment override.
- **Drivers & Vehicles:** Onboard drivers, assign/verify vehicles (`BIKE`, `SCOOTER`, `CAR`, `VAN`) with weight/volume capacities, monitor reliability score & active load.
- **Analytics & SLA Reports:** On-time SLA %, average pickup/delivery times, driver leaderboard, hub volume, failure breakdown, and CSV export.
- **Billing & Subscription:** Usage meters (hubs, drivers, members, monthly deliveries), plan upgrade/downgrade via built-in Sandbox Checkout, and downloadable invoices.

### 5.3 Portal 3: Delivery Partner Mobile-First Portal (`/driver/*`)
Designed for mobile viewports (`375px+`) with large touch targets:
- **Onboarding & Vehicle Profile:** View assigned hub and vehicle verification status.
- **Availability Controls:** Toggle `OFFLINE` / `AVAILABLE` / `ON_BREAK`.
- **Incoming Dispatch Offer Modal:** Real-time Socket.IO notification with 45-second countdown timer, pickup/dropoff addresses, estimated distance, package weight, and Accept / Reject (with reason) actions.
- **Active Job Execution:**
  - Ordered task checklist (`PICKUP` -> `DROP_OFF`)
  - Interactive Leaflet route map + "Open in OpenStreetMap" external navigation link
  - **Live GPS Broadcaster:** Browser Geolocation API + integrated **"Simulate Route Movement"** toggle for zero-hardware laptop/demo testing
- **Proof of Delivery (POD) & Failure Capture:**
  - Verify 6-digit customer OTP (hashed server-side, max 5 attempts)
  - Capture/upload delivery photo (JPEG/PNG/WebP <= 5MB -> MinIO/local storage)
  - Optional HTML5 canvas digital signature
  - Automatic GPS coordinate & dropoff proximity capture
  - Structured Failed Delivery reporting (`CUSTOMER_UNAVAILABLE`, `WRONG_ADDRESS`, `REFUSED`, `DAMAGED`, `OTHER`) + photo evidence
- **History & Earnings Summary:** Completed deliveries, reliability metrics, and payout/COD summary.

### 5.4 Portal 4: Customer Portal & Public Live Tracking (`/customer/*` & `/track/:trackingToken`)
- **Customer Portal (`/customer/*`):** Registration/login, saved pickup/drop addresses, point-to-point booking wizard with Leaflet map pins & live fee quote, order history, **authenticated Delivery OTP display** (for owned active orders), eligible cancellation, and post-delivery 1–5 star rating + feedback.
- **Public Live Tracking (`/track/:trackingToken`):**
  - Unauthenticated access via cryptographically random `trackingToken` exposing a strictly scoped non-sensitive DTO (no PII leakage of internal org/driver records and **never** exposes the delivery OTP)
  - Live Leaflet map with pickup pin, dropoff pin, OSRM route polyline, and smoothly updating driver marker
  - Live ETA countdown and step-by-step status timeline
  - Masked driver contact & vehicle details

---

## 6. Core Functional Requirements

### 6.1 Delivery Lifecycle State Machine
Valid `deliveryStatus` transitions:
- Happy path: `CREATED` -> `QUEUED` -> `ASSIGNED` -> `PICKUP_EN_ROUTE` -> `PICKED_UP` -> `IN_TRANSIT` -> `ARRIVED` -> `DELIVERED`
- Cancellation: `CANCELLED` (permitted from `CREATED`, `QUEUED`, `ASSIGNED` prior to pickup)
- Failure & Return: `FAILED` (permitted from `PICKUP_EN_ROUTE`, `PICKED_UP`, `IN_TRANSIT`, `ARRIVED` with mandatory `failureReason`); optional `FAILED` -> `RETURNED`

Every transition validates against the shared transition table in `packages/shared`, appends an immutable `statusHistory` record, and writes an `outboxEvent` for Socket.IO and tenant webhook dispatch.

### 6.2 Independent Payment State Machine
`paymentStatus`: `PENDING` | `AUTHORIZED` | `PAID` | `FAILED` | `REFUNDED`.
- Completing delivery (`DELIVERED`) does **not** implicitly mark `paymentStatus = PAID`; Cash-on-Delivery (COD) requires explicit settlement confirmation.

### 6.3 Intelligent Auto-Dispatch Engine
Deterministic candidate scoring in `[0, 1]`:
$$\text{Score} = 0.40 D + 0.25 W + 0.15 C + 0.10 Z + 0.10 R$$
- `D`: Proximity from driver's Redis/DB GPS coordinates to pickup hub/location
- `W`: Workload capacity (`1 - activeDeliveryCount / maxConcurrentDeliveries`)
- `C`: Vehicle weight/volume capacity fit
- `Z`: Geofenced zone / hub affinity (`1.0` inside assigned zone/hub, `0.5` fallback)
- `R`: Historical acceptance and on-time reliability score
- Protected by `DistributedLock` (`InProcessLock` in default ₹0 Redis-free mode, swappable for Redis lock) + MongoDB atomic `findOneAndUpdate` + named partial unique indexes on `deliveryAssignments` (`uniq_delivery_offered`, `uniq_delivery_accepted`).
- While an offer is `OFFERED`, the delivery remains `QUEUED` (only `pendingOfferCount` on the driver is reserved). When the driver accepts, the assignment becomes `ACCEPTED` and the delivery atomically transitions `QUEUED -> ASSIGNED`.
- 45-second `OfferTimeoutWorker` (2s MongoDB polling loop in Redis-free mode, swappable for BullMQ delayed jobs) automatically expires unanswered offers, releases the driver's pending offer reservation, excludes the timed-out driver for that round, and cascades to the next candidate (up to 3 attempts before writing a `dispatch.escalation` outbox event).

### 6.4 Real-Time Tracking & GPS Validation
- Single-node Socket.IO rooms (`org:{id}`, `org:{id}:dispatch`, `hub:{id}`, `driver:{id}`, `delivery:{id}`, `tracking:{trackingToken}`) gated by JWT/`trackingToken` handshake + DB membership/ownership checks (`@socket.io/redis-adapter` pluggable later when scaling horizontally).
- GPS ingestion validates coordinates, rejects timestamps > 2 minutes stale or > 30s future, flags teleportation jumps (> 180 km/h implied speed with >= 200m displacement), updates `driver:loc:{driverId}` in `CacheStore` (10-min TTL), broadcasts recalculated ETA, and throttles `locationHistory` persistence (max every 15s or >= 50m displacement; 7-day MongoDB TTL auto-cleanup).

### 6.5 Proof of Delivery (POD) & OTP Security (Live — v0.7.0)
- On pickup (`PICKED_UP` / `IN_TRANSIT`) or authenticated customer lookup, generate a 6-digit OTP; persist `sha256(otp + salt)` for verification (plus a short-lived AES-256-GCM `otpCiphertext` wiped upon verification, lockout, completion, failure, or expiry) with `otpExpiresAt` (4h) and `otpAttempts` (max 5 before `423 OTP_LOCKED_MAX_ATTEMPTS`). Plaintext OTP is **never** stored in MongoDB and **never** returned on public `/track/:trackingToken`.
- OTP is delivered only through verified customer channels: authenticated Customer Portal (`GET /api/v1/deliveries/:id/otp` for the owning `CUSTOMER` only) or email sent to the verified recipient/customer address via `EmailService`.
- Proof photos & HTML5 digital signatures upload via route-scoped `express.json({ limit: '8mb' })` + strict Zod validation + binary magic-byte checks (JPEG/PNG/WebP `<= 5 MB`) stored behind the `StorageAdapter` interface (`LocalDiskStorageAdapter` default; served authenticated with `X-Content-Type-Options: nosniff`). *Note:* On Render Free instances, local disk storage is ephemeral across container restarts; swap in Cloudflare R2 / MinIO via `StorageAdapter` for persistent production blob storage.
- Override allowed only for authorized `DISPATCHER` / `HUB_MANAGER` / `BUSINESS_ADMIN` / `BUSINESS_OWNER` (`pod.override`) with mandatory reason logged permanently to `AuditLog` (`POD_OTP_OVERRIDE`).
- Payment settlement (`POST /api/v1/deliveries/:id/payment/settle`) stays strictly decoupled from `DELIVERED`; drivers can only mark assigned `COD` orders as `PAID`.

### 6.6 SaaS Plans, Limits & Billing
| Plan | Hubs | Drivers | Monthly Deliveries | Key Features |
| :--- | :--- | :--- | :--- | :--- |
| `FREE` | 1 | 3 | 100 | Manual dispatch, basic tracking |
| `STARTER` | 3 | 15 | 1,500 | Geofenced zones, CSV bulk import |
| `PROFESSIONAL` | 10 | 75 | 15,000 | Auto-Dispatch, API Keys, Outbound Webhooks, Advanced SLA Analytics |
| `ENTERPRISE` | Custom | Custom | Custom | Custom limits, dedicated configuration |

Limits enforced strictly on backend endpoints via `checkPlanLimit(...)`. Plan upgrades activate exclusively through HMAC-verified payment webhooks (`POST /api/v1/webhooks/payments`) with `idempotencyKeys` protection.

---

## 7. Non-Functional Requirements

1. **Zero-Cost Local & Cloud Portability:** Runs 100% locally via `docker-compose up` (MongoDB 1-node `rs0` replica set, Redis, MinIO, Mailpit) and uses free OpenStreetMap/OSRM/Nominatim services with Haversine fallback.
2. **Strict Type Safety:** `strict: true` and `noUncheckedIndexedAccess: true` across `packages/shared`, `apps/api`, and `apps/web`.
3. **ACID Consistency:** Multi-document mutations (dispatch assignment, delivery creation + usage increment, payment webhook + subscription + invoice) execute inside MongoDB replica set transactions.
4. **Security & Isolation:** Zero trust on client-supplied `organizationId`; mandatory scoped repository queries; rotating refresh tokens with reuse-detection revocation; rate limiting on auth, OTP, and GPS endpoints; strict Zod input stripping.
5. **Observability:** Pino structured JSON logs with `x-request-id` correlation IDs, `/health` & `/ready` probes, and Swagger/OpenAPI UI at `/api/docs`.
6. **Testing & Quality Gates:** Automated unit, integration, cross-tenant IDOR, dispatch concurrency, webhook idempotency, OTP lockout, and Playwright E2E full-lifecycle tests.

---

## 8. End-to-End Deployment & Release Criteria

- **Local Development:** `docker-compose up -d`, `pnpm install`, `pnpm seed:demo`, `pnpm dev` launches API + Web + BullMQ workers cleanly.
- **Containerized Production Build:** Multi-stage production `Dockerfile`s for `apps/api` and `apps/web` (Nginx static/SPA + reverse proxy), validated via GitHub Actions CI (`typecheck`, `lint`, `test`, `build`, Playwright E2E).
- **Zero-Cost Deployment Targets:** Frontend on Vercel/Cloudflare Pages/Netlify; API & workers on Render/Fly.io/Railway free tiers or single VPS; MongoDB Atlas M0 + Upstash Redis free tier + Cloudflare R2/MinIO + Brevo/Mailpit SMTP.
- **Release Acceptance:** All 10 phased milestones completed, all mandatory security/concurrency test gates green, and comprehensive operational documentation verified.
