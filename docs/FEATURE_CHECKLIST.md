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
- [x] **Offline Unit/API Test Gate:** Cross-tenant IDOR (12 scenarios), token-family reuse, concurrent refresh, cookie attrs, & escalation tests
- [ ] **Live MongoDB `rs0` Integration Test:** Pending live replica-set environment (`pnpm --filter @dispatchos/api test:integration`)

## Phase 3: Hubs, Geofenced Zones & Drivers
- [ ] Hubs CRUD with GeoJSON `Point` (`2dsphere`)
- [ ] Delivery Zones CRUD with GeoJSON `Polygon` + interactive Leaflet polygon editor
- [ ] Vehicles & Drivers onboarding + availability status (`OFFLINE` | `AVAILABLE` | `ON_BREAK`)
- [ ] `pnpm seed:demo` script (2 tenants, hubs, zones, 5 drivers, sample deliveries, live demo)

## Phase 4: Delivery Requests, Customer Portal & External API
- [ ] Delivery State Machine + immutable `statusHistory` + `outboxEvents`
- [ ] `RoutingAdapter` (OSRM + Haversine fallback) & `GeocodingAdapter` (Nominatim + Redis cache)
- [ ] Intake 1: Business Dashboard manual creation + bulk CSV upload
- [ ] Intake 2: Customer Booking Portal (`/customer/*`) + saved addresses + quote calculator
- [ ] Intake 3: External Merchant API (`POST /integrations/deliveries`, `x-api-key`, `idempotency-key`)

## Phase 5: Intelligent Dispatch Engine
- [ ] Scoring engine (`0.40D + 0.25W + 0.15C + 0.10Z + 0.10R`)
- [ ] Redis distributed lock + MongoDB atomic conditional update (delivery stays `QUEUED` during `OFFERED`; transitions `QUEUED -> ASSIGNED` on accept) + partial unique indexes on `deliveryAssignments`
- [ ] BullMQ 45s offer-timeout worker + automatic re-offer (up to 3 attempts) + escalation alert
- [ ] Split-screen Live Dispatch Console + Manual Override (audited)
- [ ] **Test Gate:** Parallel dispatch concurrency test

## Phase 6: Live GPS Tracking & Socket.IO
- [ ] Socket.IO + `@socket.io/redis-adapter` + room authorization handshake
- [ ] GPS ingestion validation (bounds, staleness >2m, speed jump >180 km/h)
- [ ] Redis geo cache (`driver:loc:{driverId}`) + throttled `locationHistory` persistence
- [ ] Public Live Tracking Page (`/track/:trackingToken`) with Leaflet route & ETA (no OTP, no PII)
- [ ] Driver "Simulate Route Movement" demo toggle

## Phase 7: Delivery Execution & Proof of Delivery (POD)
- [ ] Mobile-First Driver Portal (`/driver/*`, `375px+`)
- [ ] Hashed 6-digit OTP (`sha256(otp + salt)` + short-lived `otpCiphertext`), 5-attempt lockout, authenticated Customer OTP endpoint (`/deliveries/:id/otp`), verified email OTP delivery, & audited override
- [ ] `StorageService` (MinIO + local fallback) with 5MB magic-byte MIME validation
- [ ] HTML5 canvas digital signature + GPS proximity capture
- [ ] Structured failure reporting (`CUSTOMER_UNAVAILABLE`, `WRONG_ADDRESS`, `REFUSED`, `DAMAGED`, `OTHER`)
- [ ] Independent `paymentStatus` (COD vs. Prepaid)
- [ ] **Test Gate:** OTP lockout & magic-byte upload tests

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
