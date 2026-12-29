# DispatchOS — System Architecture

## 1. Architectural Principles

1. **Modular Monolith Backend + Shared Contract Package:** Single deployable Express + Socket.IO + BullMQ runtime (`apps/api`) backed by strict TypeScript contracts in `packages/shared`, ensuring zero drift between frontend validation, backend DTOs, RBAC rules, and state machines.
2. **100% Free & Swappable Adapter Layer:** All external infrastructure (Maps/Routing, Geocoding, Payments, Object Storage, Email) sits behind TypeScript interfaces in `apps/api/src/adapters/`.
3. **Backend-First Truth & Strict Tenant Isolation:** No client-trusted tenant identifiers; every repository query enforces `organizationId` (and `hubId` when hub-scoped).
4. **Eventual Consistency via Transactional Outbox (₹0 Redis-Free Default):** State mutations commit atomically inside MongoDB Replica Set (`rs0` / Atlas M0) transactions alongside `outboxEvents`. By default (`REDIS_ENABLED=false`), DispatchOS runs on a single instance using in-memory `CacheStore`/`InProcessLock` (`apps/api/src/adapters/infra/`) plus MongoDB-backed polling jobs (starting in Phase 5); Redis + BullMQ + `@socket.io/redis-adapter` remain cleanly optional for future multi-instance scaling.

---

## 2. Monorepo Topology (`pnpm` Workspaces)

```text
dispatchos/
├── apps/
│   ├── api/                     # Node.js + Express + Socket.IO + BullMQ + Mongoose
│   │   ├── src/
│   │   │   ├── config/          # Zod env schema, MongoDB, Redis, Pino logger, OpenAPI
│   │   │   ├── adapters/        # PaymentGateway, RoutingAdapter, GeocodingAdapter, StorageService, EmailService
│   │   │   ├── middleware/      # auth, rbac, tenantContext, planLimit, validate, errorHandler, rateLimiter
│   │   │   ├── modules/         # auth, platform, organizations, billing, hubs, zones, drivers, deliveries, dispatch, tracking, pod, notifications, analytics
│   │   │   ├── jobs/            # BullMQ queues & workers
│   │   │   ├── sockets/         # Socket.IO auth handshake, rooms, emitters
│   │   │   ├── app.ts
│   │   │   └── server.ts
│   │   └── tests/               # unit, integration, tenant-isolation, concurrency, sockets
│   └── web/                     # React + Vite + TypeScript + Redux Toolkit + RTK Query + Tailwind
│       └── src/
│           ├── app/             # store, baseApi, router
│           ├── components/      # UI primitives, DataTable, LeafletMap, Charts, Skeletons
│           ├── features/        # auth, admin, business, hubs, dispatch, driver, customer, tracking, billing, analytics
│           ├── layouts/         # AdminLayout, BusinessLayout, DriverMobileLayout, PublicTrackingLayout
│           └── lib/             # socket client, gps simulator, formatters
├── packages/
│   └── shared/                  # Shared TS types, Zod DTOs, RBAC matrix, state machines, error codes
├── docker/
│   └── mongo-init.js            # Single-node replica set (rs0) bootstrap
├── docs/                        # PRD, Architecture, DB, API, Security, Roadmap, Checklist
├── docker-compose.yml           # mongo (rs0), redis, minio, mailpit
├── package.json
├── pnpm-workspace.yaml
└── tsconfig.base.json
```

---

## 3. High-Level System Context Diagram

```mermaid
flowchart TB
    subgraph Clients["Frontend & External Consumers"]
        Web["React SPA (4 Portals)\nAdmin | Business | Driver | Customer/Track"]
        ExtERP["External Merchant / ERP\n(x-api-key + Idempotency-Key)"]
    end

    subgraph API["DispatchOS Backend (apps/api)"]
        Express["Express REST API (/api/v1)\nAuth | RBAC | TenantContext | Zod"]
        WS["Socket.IO Server\n(@socket.io/redis-adapter)"]
        Workers["BullMQ Workers\nOfferTimeout | WebhookRetry | Email | SLA"]
        Adapters["Adapter Interfaces\nPayment | OSRM | Nominatim | Storage | Email"]
    end

    subgraph Data["Zero-Cost Docker / Free-Tier Infrastructure"]
        Mongo[("MongoDB 7 (rs0)\nACID Transactions + 2dsphere")]
        Redis[("Redis 7\nCache | Locks | Geo | BullMQ | PubSub")]
        MinIO[("MinIO (S3)\nPOD Photos & Signatures")]
        Mailpit["Mailpit\nLocal SMTP Capture UI"]
        OSRM["Public OSRM & Nominatim\n(Free OSM + Haversine Fallback)"]
    end

    Web -->|HTTPS REST| Express
    Web <-->|WSS Real-Time| WS
    ExtERP -->|POST /integrations/deliveries| Express

    Express --> Mongo
    Express --> Redis
    Express --> Adapters
    WS <--> Redis
    Workers --> Mongo
    Workers --> Redis
    Workers --> Adapters

    Adapters --> MinIO
    Adapters --> Mailpit
    Adapters --> OSRM
```

---

## 4. Zero-Cost Adapter Interfaces (`apps/api/src/adapters/`)

| Adapter Interface | Default Free Implementation | Optional Production Swap | Fallback / Resilience |
| :--- | :--- | :--- | :--- |
| `PaymentGateway` | `SandboxPaymentAdapter` (local checkout flow + real HMAC-SHA256 webhooks) | `RazorpayAdapter` / `StripeAdapter` (env-gated) | Deterministic idempotency replay protection |
| `RoutingAdapter` | `OsrmRoutingAdapter` (public OSRM `/route/v1/driving`) | Self-hosted OSRM / Mapbox Directions | **Automatic Haversine distance + ETA fallback** (40 km/h urban avg) if OSRM times out or errors |
| `GeocodingAdapter` | `NominatimAdapter` (backend proxy + Redis 24h cache, 1 req/s polite rate limit) | Photon / Google Geocoding | Manual lat/lng pin placement on Leaflet map |
| `StorageService` | `MinioStorageAdapter` (S3-compatible Docker MinIO) + `LocalDiskStorageAdapter` | Cloudflare R2 / AWS S3 | Presigned/scoped upload validation (magic-bytes + 5MB limit) |
| `EmailService` | `NodemailerMailpitAdapter` (Docker Mailpit SMTP + Web UI) | Brevo / Resend / SMTP | BullMQ retry with exponential backoff |

---

## 5. Core Subsystem Flows

### 5.1 Auto-Dispatch & Concurrency Control
```mermaid
sequenceDiagram
    autonumber
    participant D as Dispatcher / System
    participant API as DispatchService
    participant Redis as Redis (Lock + Geo)
    participant Mongo as MongoDB (rs0)
    participant BQ as BullMQ (45s Delay)
    participant WS as Socket.IO
    participant DR as Driver

    D->>API: POST /dispatch/auto-assign (deliveryId)
    API->>Redis: SET lock:dispatch:delivery:{id} NX EX 10
    alt Lock held by another request
        API-->>D: 409 Conflict (Dispatch in progress)
    else Lock acquired
        API->>Mongo: Fetch QUEUED delivery (no active OFFERED/ACCEPTED) + eligible AVAILABLE drivers
        API->>Redis: Read live driver GPS positions
        API->>API: Compute deterministic score (0.40D+0.25W+0.15C+0.10Z+0.10R)
        API->>Mongo: Transaction: verify delivery still QUEUED & create DeliveryAssignment(OFFERED) & increment driver pendingOfferCount
        API->>BQ: Enqueue dispatch-offer-timeout (delay: 45s)
        API->>WS: Emit dispatch:offer to driver:{driverId}
        API->>Redis: DEL lock:dispatch:delivery:{id}
        API-->>D: 200 OK (Assignment OFFERED, Delivery remains QUEUED)
    end

    alt Driver Accepts within 45s
        DR->>API: POST /dispatch/offers/{assignmentId}/accept
        API->>Mongo: Transaction: Assignment(OFFERED->ACCEPTED), Delivery(QUEUED->ASSIGNED, set assignedDriverId), driver(pendingOfferCount-1, activeDeliveryCount+1)
        API->>WS: Emit dispatch:accepted & delivery:status-updated
    else Driver Rejects or 45s Timeout Fires
        API->>Mongo: Transaction: Assignment(OFFERED->REJECTED/EXPIRED), driver(pendingOfferCount-1), Delivery stays QUEUED
        API->>API: Exclude driver & cascade auto-assign (max 3 attempts)
    end
```

### 5.2 Real-Time GPS Pipeline & Throttling
1. Driver portal (Browser Geolocation or integrated **Simulate Route Movement** toggle) emits `driver:ping` over Socket.IO or `POST /api/v1/tracking/location`.
2. Backend verifies active assignment ownership, validates coordinate bounds (`lat` in `[-90, 90]`, `lng` in `[-180, 180]`), rejects timestamps older than 2 minutes, and flags implied speeds > 180 km/h as anomalies.
3. Updates Redis key `driver:loc:{driverId}` (TTL 600s) with `{ lat, lng, heading, speedKmh, updatedAt }`.
4. Recalculates ETA via `RoutingAdapter` (cached/throttled) and broadcasts `driver:location-updated` to `org:{orgId}:dispatch` and `delivery:{deliveryId}`.
5. Throttles MongoDB writes to `locationHistory` (persisted only if >= 15 seconds elapsed OR >= 50 meters moved since last persisted point).

### 5.3 Outbox & Outbound Tenant Webhooks
- Domain state changes write an `OutboxEvent` inside the same MongoDB transaction as the entity update.
- BullMQ worker polls/processes `outboxEvents`, emits Socket.IO broadcasts via `@socket.io/redis-adapter`, sends in-app/email notifications (including OTP emails to verified recipient/customer channels — never via public Socket.IO rooms), and delivers HMAC-SHA256 signed POST requests (`x-dispatchos-signature`, `x-dispatchos-event`, `x-dispatchos-delivery-id`) to tenant `webhookUrl` endpoints with exponential backoff retries (up to 5 attempts).

### 5.4 Browser Auth & Single-Flight Token Refresh (`apps/web`)
- `apps/web` stores the short-lived Access JWT strictly **in memory** inside Redux state (`authSlice`), never in `localStorage` or `sessionStorage`.
- The rotating Refresh Token lives in an `HttpOnly`, `SameSite=Lax` cookie scoped to `Path=/api/v1/auth`.
- RTK Query `baseApi` wraps `fetchBaseQuery` with a **single-flight refresh mutex** so concurrent `401` responses trigger only one `POST /api/v1/auth/refresh` call and share the refreshed token without triggering false token-reuse revocation.
- Phase 2 implemented modules: `apps/api/src/modules/{auth,organizations,platform}`, `apps/api/src/models/{User,RefreshToken,PasswordResetToken,Organization,Subscription,Membership,AuditLog}.model.ts`, `apps/api/src/adapters/email/emailService.ts`, and `apps/web/src/features/{auth,business,platform}`.

---

## 6. Docker Compose Local Infrastructure (`docker-compose.yml`)

| Service | Image | Purpose | Exposed Ports (Local) |
| :--- | :--- | :--- | :--- |
| `mongo` | `mongo:7` | Primary DB configured as 1-node replica set `rs0` via `docker/mongo-init.js` for ACID transactions | `27017` |
| `redis` | `redis:7-alpine` | BullMQ queues, distributed dispatch locks, GPS geo cache, rate limiter store, Socket.IO adapter | `6379` |
| `minio` | `minio/minio` | S3-compatible object storage for POD photos, digital signatures, and driver documents | `9000` (API), `9001` (Console) |
| `mailpit` | `axllent/mailpit` | Zero-cost SMTP capture server + web UI for transactional email verification | `1025` (SMTP), `8025` (Web UI) |

---

## 7. Deployment Architecture (Zero-Cost Production Path)

- **Containerization:**
  - `apps/api/Dockerfile`: Multi-stage Node 20 Alpine build compiling `packages/shared` + `apps/api`, running API + BullMQ workers cleanly with graceful `SIGTERM` shutdown.
  - `apps/web/Dockerfile`: Multi-stage Node build -> Nginx Alpine serving SPA assets with `/api` and `/socket.io` reverse-proxy rules.
- **Free-Tier Cloud Hosting Mapping:**
  - **Web SPA:** Vercel / Cloudflare Pages / Netlify (Free)
  - **API & Workers:** Render / Fly.io / Railway Free Tier or single Docker host
  - **Database:** MongoDB Atlas M0 (512 MB free replica set with `2dsphere` support)
  - **Redis:** Upstash Redis (Free tier)
  - **Object Storage:** Cloudflare R2 (10 GB free S3-compatible) or MinIO
  - **Email:** Brevo / Resend free SMTP tier
