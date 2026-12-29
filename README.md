# DispatchOS

Multi-tenant B2B last-mile delivery, fleet dispatch, and live tracking SaaS monorepo (*One Platform. Every Delivery. Complete Operational Control.*).

> **Project Status:** v0.7.0 — Phases 0–7 + Premium Responsive Command Center UI, Live Socket.IO GPS Tracking & Proof of Delivery (OTP, Photo, Signature, Override & Independent COD Settlement) complete and verified live on a **₹0 Redis-free default** (MongoDB Atlas M0 / local `rs0` + single-instance Node/Express/Socket.IO on Render + React/Vite/Leaflet on Netlify). Redis/BullMQ, `@socket.io/redis-adapter`, and persistent R2/MinIO blob storage remain optional behind adapter interfaces.

## Monorepo Architecture

DispatchOS uses a **Domain-Driven Modular Monolith** backend + **Portal-Sliced** frontend + **Shared Contracts** package so new contributors can locate any domain or screen in one place:

```text
DISPATCHOS/
├── packages/
│   └── shared/                     # @dispatchos/shared — Single source of truth
│       └── src/
│           ├── rbac/               # 29 canonical permissions, roles & escalation guards
│           ├── state-machines/     # Delivery, Assignment, Payment & Subscription FSMs
│           ├── geo/                # Haversine, polygon & route polyline math
│           ├── errors/             # Canonical error codes & HTTP status mapping
│           ├── types/              # DTOs, enums & API envelope types
│           └── schemas/            # Domain-grouped Zod .strict() *.schema.ts files
├── apps/
│   ├── api/                        # @dispatchos/api — Express + Mongoose + Socket.IO
│   │   ├── src/
│   │   │   ├── core/               # Cross-cutting infrastructure & adapter seams
│   │   │   │   ├── config/         # Zod env loader, MongoDB, Redis & Pino logger
│   │   │   │   ├── db/             # Shared models (AuditLog, IdempotencyKey, OutboxEvent), mappers & repo composer
│   │   │   │   ├── middleware/     # requireAuth, tenantContext, CSRF, rateLimit, validate, errorHandler
│   │   │   │   ├── realtime/       # SocketGateway & zero-PII room broadcasters
│   │   │   │   ├── adapters/       # CacheStore, DistributedLock, StorageAdapter, Email, OSRM, Nominatim
│   │   │   │   ├── routes/         # /api/v1/health & /api/v1/ready
│   │   │   │   ├── utils/          # AppError, Argon2id/AES/SHA helpers, JWT, cookies, response envelope
│   │   │   │   └── types/          # Express Request augmentation
│   │   │   ├── modules/            # Self-contained business domains (model + repo + service + routes)
│   │   │   │   ├── auth/           # Users, refresh-token families, password resets
│   │   │   │   ├── organizations/  # Organizations, memberships, subscriptions, API keys
│   │   │   │   ├── platform/       # SUPER_ADMIN governance & platform audit queries
│   │   │   │   ├── fleet/          # Hubs, geofenced zones, vehicles & drivers
│   │   │   │   ├── deliveries/     # Dashboard/CSV/Customer/API intake, quotes & public tracking
│   │   │   │   ├── dispatch/       # Scoring engine, atomic auto/manual assign & timeout worker
│   │   │   │   ├── tracking/       # GPS validation, throttling, live ETA & route polylines
│   │   │   │   └── pod/            # Hashed 6-digit OTP, photo/signature POD, override & COD settlement
│   │   │   ├── scripts/            # Idempotent demo seed (seedDemo.ts)
│   │   │   ├── app.ts              # Wires core middleware + module routers
│   │   │   └── server.ts           # Entry point (HTTP, Socket.IO, OfferTimeoutWorker)
│   │   └── tests/
│   │       └── helpers/            # Modular in-memory test repositories mirroring src/modules/*
│   └── web/                        # @dispatchos/web — React 18 + Vite + RTK Query + Leaflet
│       └── src/
│           ├── app/                # Env, Redux store, router, providers & typed hooks
│           ├── shared/             # API slices, AppShell, LeafletMap, UI primitives, hooks, theme, toasts, public Home/404
│           └── features/           # Portal & Auth slices
│               ├── auth/           # Login, Register, Profile, Forgot/Reset, Invite, guards & authSlice
│               ├── ops/            # /app/* — Overview, Settings, Team, Integrations, deliveries/, dispatch/, fleet/
│               ├── driver/         # /driver — Mobile-first rider portal & route simulator
│               ├── customer/       # /customer/* — Booking, orders & tracking/ (/track/:trackingToken)
│               └── admin/          # /admin/* — Super Admin organizations & audit logs
├── docker/                         # MongoDB single-node rs0 init script
├── docs/                           # Product, architecture, API, DB, security, roadmap & setup docs
├── docker-compose.yml              # mongo (rs0), minio, mailpit & optional redis profile
├── pnpm-workspace.yaml
└── tsconfig.base.json
```

## How Core Flows Work Behind the Scenes

1. **Auth & Zero-Trust Multi-Tenancy:** Passwords use Argon2id; short-lived access JWTs live **strictly in Redux memory**; rotating refresh tokens live in an `HttpOnly` cookie scoped to `/api/v1/auth` with family reuse revocation and CSRF (`Origin` + `x-dispatchos-csrf: 1`) checks. Every tenant query scopes strictly to the JWT-verified `organizationId` (and `hubIds` for `HUB_MANAGER`).
2. **Delivery Intake (3 Channels -> `QUEUED`):** Orders enter via Dashboard/CSV, Customer Booking Portal, or External Merchant API (`x-api-key` + `idempotency-key`). Quotes match `$geoIntersects` zones + OSRM routing (Haversine fallback), write `[CREATED, QUEUED]` history, increment subscription usage, and append an `outboxEvent` in one MongoDB transaction.
3. **Intelligent Dispatch & Timeout Cascade:** `scoringEngine.ts` ranks eligible drivers (`0.40D + 0.25W + 0.15C + 0.10Z + 0.10R`). `autoAssign` locks the delivery, relies on partial unique indexes (`uniq_delivery_offered`, `uniq_delivery_accepted`), keeps the delivery `QUEUED` while `OFFERED`, and uses a 2s `OfferTimeoutWorker` to expire/cascade 45s offers up to 3 attempts.
4. **Live GPS Tracking & Socket.IO:** Authenticated drivers push pings via `driver:ping` (WS) or `POST /api/v1/tracking/location` (HTTP). Coordinates are validated (staleness, clock skew, >180 km/h teleportation), cached in memory, throttled to `locationHistory` (7-day TTL), and fanned out to internal rooms vs. **zero-PII** public `tracking:{token}` rooms.
5. **Proof of Delivery (POD) & Decoupled COD Settlement:** Active deliveries generate a hashed 6-digit OTP (`sha256(otp:salt)` + wiped AES-256-GCM ciphertext) visible strictly to the owning authenticated `CUSTOMER` (never public `/track/:token`). Drivers complete drop-offs via `PodCompletionSheet` (6-digit OTP, magic-byte-checked JPEG/PNG/WebP photo `<= 5 MB`, HTML5 `SignaturePad`, proximity readout, or failure reporting). `DELIVERED` leaves `paymentStatus` independent (`PENDING -> PAID` / `FAILED` / `REFUNDED`). *Note:* `LocalDiskStorageAdapter` on Render Free is ephemeral across restarts — swap in Cloudflare R2 / MinIO via `StorageAdapter` for persistent production media.

## Live Demo Deployments

- **Web App (Netlify):** https://dispatchos-app.netlify.app/
- **API & Socket.IO (Render Free):** https://dispatchos-api-su0t.onrender.com/api/v1/health
- **Quality Gate (v0.7.0):** `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` — **23/23 test files, 76/76 tests passing** (`@dispatchos/shared`: 19, `@dispatchos/api`: 29, `@dispatchos/web`: 28).

## Requirements

- **Node.js:** `>= 20.0.0`
- **pnpm:** `>= 9.0.0`

## Getting Started

1. Copy `.env.example` to `.env` and configure `MONGODB_URI` (MongoDB Atlas M0 free tier or local `rs0`).
2. Follow [`docs/LOCAL_DEV_SETUP.md`](docs/LOCAL_DEV_SETUP.md) for Docker and non-Docker options.
3. Install dependencies, seed optional demo data, and start the workspace:

```bash
pnpm install
pnpm seed:demo   # optional (requires MONGODB_URI)
pnpm dev
```

## Documentation

- [`docs/PRD.md`](docs/PRD.md) — Product requirements
- [`docs/SYSTEM_ARCHITECTURE.md`](docs/SYSTEM_ARCHITECTURE.md) — System architecture
- [`docs/API_SPECIFICATION.md`](docs/API_SPECIFICATION.md) — API specification
- [`docs/DATABASE_DESIGN.md`](docs/DATABASE_DESIGN.md) — Database design
- [`docs/SECURITY_ARCHITECTURE.md`](docs/SECURITY_ARCHITECTURE.md) — Security architecture
- [`docs/DEVELOPMENT_ROADMAP.md`](docs/DEVELOPMENT_ROADMAP.md) — Roadmap
- [`docs/FEATURE_CHECKLIST.md`](docs/FEATURE_CHECKLIST.md) — Feature checklist
- [`docs/LOCAL_DEV_SETUP.md`](docs/LOCAL_DEV_SETUP.md) — Local development guide

## License

Licensed under the [MIT License](LICENSE).
