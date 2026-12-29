# DispatchOS — Master Feature Checklist

## Phase 0: Architecture & Documentation
- [x] Workspace inspection & toolchain verification
- [x] `docs/PRD.md` (v1.0)
- [x] `docs/SYSTEM_ARCHITECTURE.md`
- [x] `docs/DATABASE_DESIGN.md`
- [x] `docs/API_SPECIFICATION.md`
- [x] `docs/SECURITY_ARCHITECTURE.md`
- [x] `docs/DEVELOPMENT_ROADMAP.md`
- [x] `docs/FEATURE_CHECKLIST.md`

## Phase 1: Monorepo, Docker & Foundation
- [x] `pnpm-workspace.yaml`, `tsconfig.base.json` (`strict: true`, `noUncheckedIndexedAccess: true`)
- [x] `packages/shared` (types, Zod DTOs, 29 canonical permissions + RBAC matrix, state machine maps, error codes)
- [x] `docker-compose.yml` + `docker/mongo-init.js` (`mongo` rs0, `redis`, `pgsty/minio`, `mailpit` — live runtime pending Docker fix)
- [x] `apps/api` core (Zod env, Pino + `x-request-id`, Express, `/health`, `/ready`, error handler)
- [x] `apps/web` core (Vite, Tailwind, RTK + RTK Query `baseApi`, Router, Dark/Light theme, UI primitives)

## Phase 2: Auth, RBAC & Multi-Tenancy
- [x] Register, Login, Rotating Refresh Tokens (`HttpOnly` cookie `Path=/api/v1/auth` + reuse detection + `logout-all`)
- [x] In-memory Access JWT + RTK Query single-flight refresh mutex + Origin/`x-dispatchos-csrf` checks
- [x] Forgot/Reset Password flow (`EmailService` -> Mailpit SMTP / Console dev adapter)
- [x] Organizations, Memberships (`SUSPENDED` + `REVOKED`), Invitations (hashed token + email verification), Org Switcher
- [x] `requireAuth`, `requireGlobalRole('SUPER_ADMIN')`, `tenantContext`, `requirePermission`, `requireHubScope` middlewares
- [x] Super Admin Org Governance & Audit Log viewer UI + API
- [x] `DELETE /api/v1/organizations/members/:id` (revoke membership, forces linked driver `OFFLINE`)
- [x] **Offline Unit/API Test Gate:** Cross-tenant IDOR (12 scenarios), token-family reuse, concurrent refresh, cookie attrs, & escalation tests
- [ ] **Live MongoDB `rs0` / Atlas Integration Test:** Pending user configuring `MONGODB_URI` in `.env` (`pnpm --filter @dispatchos/api test:integration`)

## Phase 2.5: ₹0 Redis-Free Baseline
- [x] `REDIS_ENABLED=false` default in `env.ts` + graceful startup in `server.ts` + `/api/v1/ready` reports `redis.mode: "disabled"`
- [x] Adapter interfaces in `apps/api/src/core/adapters/infra/` (`CacheStore`, `DistributedLock`, `JobScheduler`)
- [x] Docker Compose `redis` moved behind `profiles: ["redis"]`
- [x] `.env` & `.env.example` prepared with empty `MONGODB_URI=` placeholder for MongoDB Atlas M0

## Phase 3: Hubs, Geofenced Zones & Drivers
- [x] Hubs CRUD with GeoJSON `Point` (`2dsphere`) + interactive Leaflet pin picker (`/app/hubs`)
- [x] Delivery Zones CRUD with GeoJSON `Polygon` + interactive Leaflet polygon drawing & point-in-polygon lookup (`/app/zones`, `GET /api/v1/zones/lookup`)
- [x] Vehicles & Drivers CRUD + combined new-driver onboarding (`POST /api/v1/drivers/onboard`) + existing-member link + suspend/reactivate/revoke (`/app/drivers`)
- [x] Mobile-first Driver availability portal (`/driver`, `GET /api/v1/drivers/me`, `PATCH /api/v1/drivers/me/availability`)
- [x] Hub checkbox selector & member revoke UI in `/app/team`
- [x] `pnpm seed:demo` script (2 tenants, 3 hubs, 4 polygon zones, 5 vehicles, 5 drivers — idempotent)
- [x] Shared geo helpers (`haversineDistanceKm`, `isPointInPolygon`, `closePolygonRing`) + unit/API/UI tests

## Phase 3.5: Premium Responsive Command Center UI (v0.3.0)
- [x] Electric Indigo + Signal Emerald WCAG AA+ light/dark design system (`Plus Jakarta Sans` + `Inter` + `JetBrains Mono`, `color-scheme`, `forced-colors`, `scrollbar-color`)
- [x] Enterprise desktop sidebar (`264px`) + top command bar + mobile slide-out drawer + quick-commerce fixed bottom tab bar (`AppShell.tsx`)
- [x] Full-bleed atmospheric Landing Page hero with SVG Hub/Zone grid preview & live API health strip
- [x] Split-screen Auth showcase (`Login`, `Register`, `Forgot/Reset Password`) with input icons & password visibility toggle
- [x] Command Center dashboard (`/app`) with real-data Bento KPI cards, live Leaflet coverage map, launch readiness checklist & roadmap strip
- [x] Container-query responsive stacked tables across Hubs, Drivers, Vehicles, Team, Organizations & Audit Logs + mobile-first Rider Portal (`/driver`)

## Phase 4: Delivery Requests, Customer Portal & External API
- [x] Delivery State Machine + immutable `statusHistory` + `outboxEvents` + `subscription.usageThisPeriod` atomic increment
- [x] `RoutingAdapter` (OSRM + Haversine fallback + cache) & `GeocodingAdapter` (Nominatim + polite rate limit + 24h cache)
- [x] Intake 1: Business Dashboard manual creation (`/app/deliveries`) + RFC-4180 bulk CSV upload (`partial` / `atomic` + template download)
- [x] Intake 2: Customer Booking Portal (`/customer/book`, `/customer/orders`) + public org slug selector + live quote + cancel + 1–5 star rating
- [x] Intake 3: External Merchant API (`POST /api/v1/integrations/deliveries`, `x-api-key`, `idempotency-key` replay & mismatch `409`) + Developer UI (`/app/integrations`)
- [x] Sanitized zero-PII public tracking endpoint & page (`GET /api/v1/track/:trackingToken`, `/track/:trackingToken`)
- [x] Unit/API/UI test gates passing (59/59 tests across 17 files)

## Phase 5: Intelligent Dispatch Engine
- [x] Deterministic scoring engine (`0.40D + 0.25W + 0.15C + 0.10Z + 0.10R`) with eligibility filtering
- [x] `InProcessLock` (`DistributedLock` seam) + MongoDB atomic conditional update (delivery stays `QUEUED` during `OFFERED`; transitions `QUEUED -> ASSIGNED` on accept) + named partial unique indexes (`uniq_delivery_offered`, `uniq_delivery_accepted`)
- [x] ₹0 Redis-free `OfferTimeoutWorker` (2s MongoDB polling) 45s expiry + automatic re-offer cascade (up to 3 attempts) + `dispatch.escalation` outbox event
- [x] Split-screen responsive Live Dispatch Console (`/app/dispatch`, mobile Queue/Map/Drivers tabs) + Manual Assign/Reassign Override (audited)
- [x] Driver Portal (`/driver`) Incoming Offer Inbox (45s countdown, Accept/Reject w/ reason) + active delivery milestone progression
- [x] **Test Gate:** Parallel 5-way `auto-assign` concurrency test, scoring unit tests, cascade/escalation/RBAC API tests, and Dispatch/Driver UI tests passing (**65/65 tests across 19 files**)

## Phase 6: Live GPS Tracking & Socket.IO
- [x] Single-node Socket.IO gateway (`socket.io` + `socket.io-client`; `@socket.io/redis-adapter` optional later) with zero-trust JWT / `trackingToken` handshake & room authorization guards
- [x] GPS ingestion validation (`locationPingSchema`, staleness >2m, future >30s, speed jump >180 km/h)
- [x] Live geo cache (`driver:loc:{driverId}`, 10m TTL) + throttled `locationHistory` persistence (15s / 50m) + 7-day MongoDB TTL index
- [x] OSRM road route polyline (+ curved `interpolateRoutePolyline` fallback) & zero-PII `GET /track/:trackingToken/route`
- [x] Upgraded `LeafletMap` (smooth gliding rotated rider markers + radar halo + `P`/`D`/`H` pins + polylines) & Dispatch Console live WS updates
- [x] Public Live Tracking Page (`/track/:trackingToken`) with real-time Socket.IO HUD, milestone stepper, ETA card & speed readout (zero OTP, zero PII)
- [x] Driver **Device GPS** & **Simulate Route Movement** zero-hardware demo broadcaster
- [x] **Test Gate:** Real-TCP Socket.IO authorization/leak/sanitization tests, GPS throttling tests, bearing/polyline tests & UI simulator tests passing (**70/70 tests across 21 files**)

## Phase 7: Delivery Execution & Proof of Delivery (POD) (Complete — Live Verified v0.7.0)
- [x] Mobile-First Driver Portal (`PodCompletionSheet` & `Report Delivery Issue` modal verified at `390×844` with zero overflow: `390px` dialog, `340px` canvas)
- [x] Hashed 6-digit OTP (`sha256(otp:salt)` + short-lived AES-256-GCM `otpCiphertext` wiped on verify/lock/complete/fail), 5-attempt `423` lockout, 4h `410` expiry, Customer-only `GET /deliveries/:id/otp`, verified email dispatch & audited `POD_OTP_OVERRIDE`
- [x] `StorageAdapter` (`LocalDiskStorageAdapter` + `InMemoryStorageAdapter`; Render Free local disk ephemeral note documented) with route-scoped `express.json({ limit: '8mb' })` + 5 MB magic-byte JPEG/PNG/WebP check + `X-Content-Type-Options: nosniff` file streaming
- [x] DPR-scaled HTML5 canvas digital signature (`SignaturePad` with `ResizeObserver`) + GPS drop-off proximity capture
- [x] Structured failure reporting (`CUSTOMER_UNAVAILABLE`, `WRONG_ADDRESS`, `REFUSED`, `DAMAGED`, `OTHER`)
- [x] Independent `paymentStatus` (`POST /deliveries/:id/payment/settle`; COD settlement separate from `DELIVERED`; driver refund `403` blocked)
- [x] Ops `PodInspectorSection` (Bearer-authenticated proof blob images, settlement controls, audited override form) + `CustomerOtpBadge` (`Show`/`Hide`/`Copy`, loading state polish)
- [x] Live-QA fix: `RegisterPage.tsx` direct `Customer` & `Delivery Partner` signup without validating hidden org fields + regression test
- [x] **Test & Live QA Gate:** OTP lockout, expiry, magic-byte upload, decoupled COD, and Customer signup tests passing (**76/76 tests across 23 files**) + verified live on `https://dispatchos-app.netlify.app/` (`6b338121c32629e0b8c210b6`) & Render API (`7993537`)

## Phase 8: Zero-Cost SaaS Billing & Notifications
- [ ] Plans (`FREE`, `STARTER`, `PROFESSIONAL`, `ENTERPRISE`) + backend `checkPlanLimit` enforcement
- [ ] Built-in Sandbox Payment Gateway + HMAC-SHA256 webhook verification + idempotency
- [ ] Subscription & Invoice PDF/viewable generation
- [ ] BullMQ Email worker (Mailpit) & Outbound tenant webhook worker (HMAC + retries)
- [ ] In-app notification bell & preferences

## Phase 9: Operational Analytics & CSV Exports
- [ ] MongoDB aggregation pipelines (SLA %, pickup/delivery averages, driver leaderboard, hub volume)
- [ ] Super Admin KPIs & System Health dashboard
- [ ] Business Analytics UI (Recharts) & CSV export (`/analytics/export.csv`)

## Phase 10: Hardening, E2E & Deployment
- [ ] Playwright E2E full-lifecycle test
- [ ] Swagger/OpenAPI UI (`/api/docs`)
- [ ] Production `Dockerfile`s + GitHub Actions CI
- [ ] Final `README.md` with architecture diagrams & deployment guide
