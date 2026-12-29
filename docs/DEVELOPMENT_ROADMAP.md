# DispatchOS — Phased Development & Deployment Roadmap

## Execution Discipline

- **Phase-by-Phase Vertical Slices:** Each phase delivers full backend + frontend + tests before proceeding.
- **Verification Gate After Every Phase:**
  ```bash
  pnpm typecheck
  pnpm lint
  pnpm test
  pnpm build
  ```
- **No Fake Business Data:** Production UI reads exclusively from MongoDB/Redis; demo data lives strictly in `pnpm seed:demo` and the explicit Driver GPS Simulator toggle.

---

## 0. Current Baseline & ₹0 Redis-Free Mode
- **Default Runtime (`REDIS_ENABLED=false`):** Runs on **MongoDB Atlas M0** (or local `rs0`) + a single Render/Node API instance + Vercel/Netlify static SPA — literally ₹0 with no Redis hosting required.
- **Adapter Seams (`apps/api/src/core/adapters/infra/`):** `CacheStore` (`InMemoryCacheStore`), `DistributedLock` (`InProcessLock` backed by MongoDB transactions & partial unique indexes), and `JobScheduler` (MongoDB polling worker arriving in Phase 5, swappable for BullMQ/Redis when `REDIS_ENABLED=true`).

## Phase 0 — Workspace Audit & Architecture Docs (Complete)
- Inspect workspace and local toolchain (`node`, `pnpm`, `docker`).
- Establish monorepo layout, Docker services, and security/multi-tenancy boundaries.
- Produce `docs/PRD.md`, `docs/SYSTEM_ARCHITECTURE.md`, `docs/DATABASE_DESIGN.md`, `docs/API_SPECIFICATION.md`, `docs/SECURITY_ARCHITECTURE.md`, `docs/DEVELOPMENT_ROADMAP.md`, and `docs/FEATURE_CHECKLIST.md`.
- **Gate:** Stakeholder approval before writing application source code.

## Phase 1 — Monorepo, Docker & Foundation
- Initialize `pnpm-workspace.yaml`, root `package.json`, `tsconfig.base.json`, ESLint + Prettier configs.
- Scaffold `packages/shared` (types, Zod schemas, RBAC permission matrix, delivery & payment state machines, error codes).
- Create `docker-compose.yml` (`mongo:7` rs0 + `docker/mongo-init.js`, `redis:7-alpine`, `minio/minio`, `axllent/mailpit`).
- Bootstrap `apps/api`: Zod env validator, Pino logger + `x-request-id`, Express app, Mongo + Redis connectors, `/api/v1/health`, `/api/v1/ready`, central error handler.
- Bootstrap `apps/web`: React + Vite + Tailwind + Redux Toolkit + RTK Query `baseApi` + React Router + dark/light theme shell + UI primitives.
- **Gate:** `docker-compose up -d`, `/ready` returns 200, React shell renders, `typecheck`/`lint`/`build` pass.

## Phase 2 — Auth, RBAC & Multi-Tenancy (Complete; Live DB `rs0` Test Pending)
- Implement `users`, `refreshTokens` (family reuse detection), `passwordResetTokens`, `organizations`, `memberships`, `subscriptions` (minimal default FREE record), `auditLogs` (immutable).
- Implement `/auth/*` (including `logout-all`, `Path=/api/v1/auth` cookie scoping, Origin + `x-dispatchos-csrf` checks), `/organizations/*` (including `/invitations/accept` and `DELETE /members/:id` revoke), `/platform/organizations`, `/platform/audit-logs`.
- Implement `requireAuth`, `requireGlobalRole('SUPER_ADMIN')`, `tenantContext`, `requirePermission`, `requireHubScope` middleware backed by the 29 canonical permissions in `packages/shared`.
- Build Auth pages (Login, Register, Forgot/Reset Password, Accept Invitation, Unauthorized, Profile + Org Switcher), in-memory access token storage + RTK Query single-flight refresh mutex, Business Settings & Team UI, and Super Admin Organization Governance & Audit Log UI.
- **Test Gate:** Offline unit/API suite (12 cross-tenant IDOR scenarios, 10 refresh-token security scenarios, cookie attributes, privilege escalation, schema/index definitions, frontend mutex & route guards); live replica-set test suite ready via `pnpm --filter @dispatchos/api test:integration` with `TEST_MONGODB_URI`.

## Phase 3 — Hubs, Geofenced Zones & Drivers (Complete; Live DB `rs0` Test Pending)
- Implemented `hubs` (`2dsphere`), `deliveryZones` (GeoJSON `Polygon` + `$geoIntersects` / ray-casting lookup), `vehicles`, `drivers`.
- Implemented combined driver onboarding (`POST /api/v1/drivers/onboard` — User + Membership + Driver in one transaction) plus existing-member linking (`POST /api/v1/drivers`) and driver access suspend/reactivate/revoke (`PATCH /api/v1/drivers/:id/membership-status`).
- Built Leaflet interactive Hub pin editor, Zone polygon drawing + live point-in-polygon lookup tool, Fleet/Drivers/Vehicles UI, Hub checkbox selector & revoke flow on Team page, and mobile-first `/driver` availability portal.
- Implemented idempotent `pnpm seed:demo` (2 tenants: MetroRush Bengaluru & QuickMed Mumbai, 3 hubs, 4 polygon zones, 5 vehicles, 5 drivers).
- **Gate:** Verified offline via `@dispatchos/shared` geo tests, API tenant/hub-scope/onboard/suspend/revoke tests, web route/UI tests, typecheck, and production build; live Atlas/rs0 check pending `MONGODB_URI`.

## Phase 4 — Delivery Requests, Customer Portal & External API Intake (Complete; Live DB `rs0` Test Pending)
- Implemented `deliveries`, `apiKeys` (SHA-256 + AES-256-GCM webhook secret), `idempotencyKeys` (24h TTL + payload hash mismatch `409`), and `outboxEvents`.
- Implemented `OsrmRoutingAdapter` (+ Haversine fallback + 10m cache) and `NominatimGeocodingAdapter` (+ 1 req/s spacing + 24h cache) proxied via `/api/v1/geocode/*`.
- Implemented all 3 intake channels: Business dashboard manual + RFC-4180 bulk CSV (`partial`/`atomic`), Customer Booking Portal (`/customer/book`, `/customer/orders`, auto-ensures `CUSTOMER` membership), and External Merchant API (`POST /api/v1/integrations/deliveries` with `x-api-key` + `idempotency-key`).
- Built `/app/deliveries`, `/app/integrations`, `/customer/book`, `/customer/orders`, and sanitized zero-PII `/track/:trackingToken`.
- **Gate:** Verified via 17/17 test files (59/59 tests), typecheck, lint, and full production build (`pnpm build`).

## Phase 5 — Intelligent Dispatch Engine (Complete; Live DB `rs0` Test Pending)
- Implemented `deliveryAssignments` model with named partial unique indexes (`uniq_delivery_offered`, `uniq_delivery_accepted`) and `{ status: 1, expiresAt: 1 }` sweep index.
- Implemented deterministic scoring engine (`0.40D + 0.25W + 0.15C + 0.10Z + 0.10R`) with eligibility gates (verified, `AVAILABLE`, load < max, active vehicle & weight fit, active membership, excluded prior reject/timeout drivers).
- Implemented `DispatchService` protected by `InProcessLock` + MongoDB transactions + atomic conditional updates (delivery stays `QUEUED` with `assignedDriverId: null` while `OFFERED`; transitions `QUEUED -> ASSIGNED` on accept or manual assign/reassign override with `AuditLog` entries).
- Implemented ₹0 Redis-free `OfferTimeoutWorker` (2s unref'd MongoDB polling worker replacing BullMQ delayed jobs) handling 45s expiry, counter release, exclusion cascade up to 3 attempts, and `dispatch.escalation` outbox events.
- Built responsive 3-pane split-screen **Live Dispatch Console** (`/app/dispatch` with mobile Queue/Map/Drivers tabs, live Leaflet coverage map, 45s countdown bars, score breakdown chips, and manual override dialog) and upgraded `/driver` with polling **Incoming Offer Inbox** (Accept/Reject modal) and active delivery step buttons.
- **Mandatory Test Gate:** Passed 19/19 test files (65/65 tests), including parallel 5-request `auto-assign` concurrency test (exactly 1 winner, 4 `409 CONFLICT_DISPATCH_LOCKED`), accept/reject cascade, timeout escalation, manual reassignment, cross-tenant IDOR, and `HUB_MANAGER` scope isolation.

## Phase 6 — Live GPS Tracking & Socket.IO (Complete; Live DB `rs0` Test Pending)
- Added `LocationHistory` model (`2dsphere`, `{ deliveryId, recordedAt }`, `{ organizationId, driverId, recordedAt }`, and **7-day MongoDB TTL** auto-cleanup for Atlas M0 safety).
- Built zero-trust single-node `SocketGateway` (`apps/api/src/core/realtime/socketGateway.ts`) with JWT & `trackingToken` handshake verification, guarded room joins (`org:*`, `hub:*`, `driver:*`, `delivery:*`, `tracking:*`), and `DELIVERY_PARTNER`-only `driver:ping`.
- Built `TrackingService` with GPS staleness (> 2 min) & future clock-skew (> 30s) rejection, teleportation detection (> 180 km/h implied speed), 10m live `CacheStore` caching (`driver:loc:{driverId}`), live ETA estimation, and 15s/50m throttled `locationHistory` persistence.
- Extended `OsrmRoutingAdapter` with `getRoutePolyline` (cached GeoJSON road route + curved `interpolateRoutePolyline` fallback) and exposed `POST /tracking/location`, `GET /tracking/deliveries/:deliveryId`, and zero-PII `GET /track/:trackingToken/route`.
- Upgraded `LeafletMap` with persistent smooth marker gliding, rotated directional live driver icons with pulsing radar halo, `P`/`D`/`H` branded markers, route/trail polylines, and `fitBoundsKey`.
- Upgraded `PublicTrackingPage` (live Socket.IO HUD, ETA card, progress stepper, speed badge, copy link, Fit Route), `DispatchConsolePage` (instant live gliding markers + `Live WS` pill + auto-refresh), and `DriverPortalPage` (browser Device GPS + zero-hardware **Simulate Route Movement** demo toggle).
- **Gate:** Verified via 21/21 test files (**70/70 tests**), including real-TCP Socket.IO room authorization, zero-PII sanitization, cross-tenant leak isolation, GPS validation/throttling, typecheck, lint, and production build.

## Phase 7 — Delivery Execution & Proof of Delivery (POD) (Complete — Live Verified v0.7.0)
- Implemented `DeliveryProof` model (unique `{ deliveryId: 1 }`, `select: false` on secrets/keys), repository, service, and per-route authenticated router (`apps/api/src/modules/pod/` — never `router.use` so public `/deliveries/organizations/public` stays accessible).
- Implemented hashed 6-digit OTP (`sha256(otp:salt)` + short-lived AES-256-GCM `otpCiphertext` wiped on verify/lock/complete/fail/expire), 4h TTL, 5-attempt lockout (`423 OTP_LOCKED_MAX_ATTEMPTS`), Customer-only `GET /api/v1/deliveries/:id/otp`, verified email dispatch, and audited dispatcher override (`POD_OTP_OVERRIDE`).
- Implemented `StorageAdapter` (`LocalDiskStorageAdapter` path-traversal safe + `InMemoryStorageAdapter`) with route-scoped `express.json({ limit: '8mb' })` + magic-byte JPEG/PNG/WebP validation (`<= 5 MB`, no `multer` dependency) and authenticated file serving with `X-Content-Type-Options: nosniff`. *Render Free note:* local disk files are ephemeral across container restarts; `StorageAdapter` enables drop-in Cloudflare R2 / MinIO persistence later.
- Implemented independent payment settlement (`POST /api/v1/deliveries/:id/payment/settle`): completing `ARRIVED -> DELIVERED` leaves `paymentStatus` untouched; drivers may only settle assigned `COD` orders as `PAID` (cannot refund).
- Built mobile-first `SignaturePad` (DPR canvas + `ResizeObserver`), `PodCompletionSheet` (6-digit segmented OTP, photo upload, signature, proximity, independent `Mark Cash Paid`), `Report Delivery Issue` modal, `CustomerOtpBadge`, and ops `PodInspectorSection` (authenticated blob image viewer, settlement actions, audited override).
- **Live Browser QA & Fixes (Deploy `6b338121c32629e0b8c210b6`):** Verified end-to-end across Customer, Owner, Driver, and zero-PII `/track/:token` (`390×844` & `1280×800`). Fixed direct `Customer`/`Delivery Partner` registration in `RegisterPage.tsx` (unregistered hidden org fields + empty optional `setValueAs`), `390×844` POD dialog/canvas width (`390px` dialog, `340px` canvas, zero overflow), and async loading flashes in `CustomerOtpBadge`/`PodInspectorSection`.
- **Mandatory Test Gate:** Passed **23/23 test files (76/76 tests)** (`@dispatchos/shared`: 19, `@dispatchos/api`: 29, `@dispatchos/web`: 28) including magic-byte rejection, 5-attempt `423` lockout, `410` expiry, `POD_OTP_REQUIRED`, `POD_OTP_OVERRIDE`, decoupled COD, driver refund `403`, and Customer signup regression.

## Phase 8 — Zero-Cost SaaS Billing & Notifications
- Implement `plans`, `subscriptions`, `payments`, `invoices`, `notifications`.
- Implement `checkPlanLimit(...)` middleware across hubs, drivers, members, monthly deliveries, and auto-dispatch.
- Implement `SandboxPaymentAdapter` checkout flow + HMAC-SHA256 signed webhook endpoint (`/api/v1/webhooks/payments`) + invoice generation.
- Implement BullMQ email worker (`NodemailerMailpitAdapter`) + Outbound tenant webhook worker with retries.
- Build Billing & Invoices UI, Super Admin Plan Manager, and In-App Notification Center.
- **Mandatory Test Gate:** Forged payment webhook signature returns `401`; duplicate valid webhook is idempotent (`200`, no double activation or duplicate invoice).

## Phase 9 — Operational Analytics & CSV Exports
- Build MongoDB aggregation pipelines for `/analytics/overview`, `/analytics/drivers`, `/analytics/sla`, and `/analytics/export.csv`.
- Build Super Admin platform analytics & system health panel (`/admin/*`).
- Build Business Analytics & SLA Reports UI using Recharts + CSV download.
- **Gate:** Aggregation accuracy tests against seeded deliveries with mixed `DELIVERED`, `FAILED`, and breached SLA records.

## Phase 10 — Hardening, E2E Tests & Deployment
- Write Playwright E2E full-lifecycle test (Business setup -> Customer booking -> Auto-Dispatch -> Driver accept -> Simulated GPS tracking -> OTP/Photo POD -> Customer rating).
- Complete Swagger/OpenAPI spec at `/api/docs`.
- Create production `Dockerfile`s (`apps/api`, `apps/web` + Nginx) and `.github/workflows/ci.yml`.
- Security review checklist audit & comprehensive `README.md` with architecture diagrams and deployment guide.
- **Gate:** Full CI pipeline green (`typecheck`, `lint`, `unit/integration tests`, `build`, `playwright e2e`).
