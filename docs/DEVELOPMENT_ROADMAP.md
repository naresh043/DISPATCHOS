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

## Phase 0 — Workspace Audit & Architecture Docs (Current)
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

## Phase 2 — Auth, RBAC & Multi-Tenancy
- Implement `users`, `refreshTokens` (family reuse detection), `organizations`, `memberships`, `auditLogs`.
- Implement `/auth/*` (including `logout-all`, `Path=/api/v1/auth` cookie scoping, Origin + `x-dispatchos-csrf` checks), `/organizations/*`, `/platform/organizations`, `/platform/audit-logs`.
- Implement `requireAuth`, `requireGlobalRole('SUPER_ADMIN')`, `tenantContext`, `requirePermission` middleware backed by the 29 canonical permissions in `packages/shared`.
- Build Auth pages (Login, Register, Switch Org), in-memory access token storage + RTK Query single-flight refresh mutex, Super Admin Organization Governance UI, and Business Team/Settings UI.
- **Mandatory Test Gate:** Cross-tenant IDOR test suite (Tenant A accessing/mutating Tenant B resources returns `403`/`404`) + refresh token reuse family-revocation test + concurrent refresh test.

## Phase 3 — Hubs, Geofenced Zones & Drivers
- Implement `hubs` (`2dsphere`), `deliveryZones` (GeoJSON `Polygon`), `vehicles`, `drivers`.
- Build Leaflet interactive Hub & Polygon Zone editor in Business Portal + Driver/Vehicle onboarding & availability UI.
- Implement `pnpm seed:demo` (2 tenants, hubs, polygon zones, 5 drivers, sample deliveries, active tracking demo).
- **Gate:** Geospatial point-in-polygon zone lookup & hub scoping verified via integration tests.

## Phase 4 — Delivery Requests, Customer Portal & External API Intake
- Implement `deliveries`, `apiKeys`, `idempotencyKeys`, `outboxEvents`.
- Implement `RoutingAdapter` (OSRM + Haversine fallback) and `GeocodingAdapter` (Nominatim + Redis cache).
- Implement Business manual + bulk CSV delivery creation, Customer Booking Portal (`/customer/*`), and External Merchant Intake (`POST /api/v1/integrations/deliveries` with `x-api-key` + `idempotency-key`).
- Enforce delivery state machine transitions and immutable `statusHistory`.
- **Gate:** Integration tests for all 3 intake channels, CSV error reporting, and invalid state transition rejection (`400`/`409`).

## Phase 5 — Intelligent Dispatch Engine
- Implement `deliveryAssignments` (with partial unique indexes on `OFFERED`/`ACCEPTED`) and deterministic scoring engine (`0.40D + 0.25W + 0.15C + 0.10Z + 0.10R`).
- Implement Redis distributed lock (`lock:dispatch:delivery:{id}`) + MongoDB atomic conditional update (delivery remains `QUEUED` during `OFFERED` with driver `pendingOfferCount` reserved; transitions `QUEUED -> ASSIGNED` only on driver accept or manual assign).
- Implement BullMQ `dispatch-offer-timeout` worker (45s expiry -> release `pendingOfferCount` -> exclude driver -> cascade up to 3 attempts -> escalate).
- Build Split-Screen Live Dispatch Console UI (queue + driver roster + manual override + 1-click auto-assign).
- **Mandatory Test Gate:** Parallel concurrency test firing simultaneous `auto-assign` requests proving zero double-assignments.

## Phase 6 — Live GPS Tracking & Socket.IO
- Configure Socket.IO + `@socket.io/redis-adapter` with JWT / `trackingToken` handshake authorization and room guards.
- Implement GPS ingestion (`POST /api/v1/tracking/location` + `driver:ping`) with staleness/teleportation validation, Redis geo cache (`driver:loc:{driverId}`), and throttled `locationHistory` writes.
- Build live Leaflet fleet map in Dispatch Console, public `/track/:trackingToken` live tracking view (non-sensitive DTO only — **no OTP, no PII**), and Driver **Simulate Route Movement** toggle.
- **Gate:** Socket.IO room authorization tests (unauthorized org/delivery joins rejected) + live GPS marker movement verified end-to-end.

## Phase 7 — Delivery Execution & Proof of Delivery (POD)
- Implement `deliveryProofs` with hashed 6-digit OTP (`sha256(otp + salt)` + AES-256-GCM `otpCiphertext` wiped on verify/expiry), 5-attempt lockout, authenticated customer retrieval (`GET /api/v1/deliveries/:id/otp`), verified email delivery, and audited dispatcher override.
- Implement `StorageService` (`MinioStorageAdapter` + `LocalDiskStorageAdapter`) with 5MB magic-byte MIME validation (`jpeg`, `png`, `webp`).
- Build Mobile-First Driver Portal (`/driver/*`): incoming offer modal with countdown, ordered task checklist, OTP entry, photo upload, HTML5 signature pad, failed-delivery reporting.
- Enforce independent `paymentStatus` (COD settlement separate from `DELIVERED`).
- **Mandatory Test Gate:** OTP brute-force lockout test (>5 wrong attempts locks; expired OTP rejected) + magic-byte upload validation test.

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
