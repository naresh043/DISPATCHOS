# DispatchOS — Security Architecture

## 1. Zero-Trust Multi-Tenancy Model

### 1.1 Strict Tenant Context Resolution
- **Rule:** Client-supplied `organizationId` in `req.body`, `req.query`, or URL params is **never** trusted as authorization proof.
- **Resolution Pipeline (`tenantContext` middleware):**
  1. `requireAuth` validates the `Authorization: Bearer <jwt>` signature, expiry, and token version.
  2. Extracts `userId` and active `organizationId` from verified JWT claims (or explicit switch validated on `/auth/switch-org`).
  3. Queries `Membership.findOne({ userId, organizationId, status: 'ACTIVE' })` and `Organization.findById(organizationId)` (verifying `organization.status === 'ACTIVE'`).
  4. Attaches immutable `req.tenant = { organizationId, role, hubIds, permissions }` to the request context.

### 1.2 Scoped Repository Enforcement
- Every repository method operating on tenant data requires `tenant: TenantContext` as its first parameter.
- Queries automatically inject `{ organizationId: tenant.organizationId }`.
- For `HUB_MANAGER`, queries on hubs, drivers, and deliveries additionally inject `{ hubId: { $in: tenant.hubIds } }`.
- `Model.findById(id)` is prohibited on tenant-owned collections; all lookups use `Model.findOne({ _id: id, organizationId })`.

### 1.3 Driver & Customer Isolation
- `DELIVERY_PARTNER` can only mutate assignments/deliveries where `assignedDriverId === currentDriver._id` (or offered `driverId`).
- `CUSTOMER` can only read/cancel/rate deliveries where `customerId === currentUser._id`.
- Public `/track/:trackingToken` uses a 256-bit random token and returns a strict projection DTO (excluding internal IDs, fees unless intended, customer email, or raw driver PII).

---

## 2. Canonical Role-Based Access Control (RBAC) Matrix

All **29 canonical permissions** live in a single source of truth in `packages/shared` (`PERMISSIONS` + `ROLE_PERMISSIONS`), consumed identically by backend route middleware (`requirePermission(...)`) and frontend route/UI guards (`<RequirePermission />`).

### 2.1 Super Admin Platform Authorization
- `SUPER_ADMIN` is governed strictly by `users.globalRole === 'SUPER_ADMIN'` (and `users.status === 'ACTIVE'`), **not** by tenant `memberships`.
- Platform routes (`/api/v1/platform/*`) use `requireAuth` + `requireGlobalRole('SUPER_ADMIN')` + `requirePermission('platform.manage')`, bypassing tenant `Membership` lookup.
- Super Admins do **not** implicitly receive tenant operational permissions (`deliveries.create`, `dispatch.assign`, etc.) unless they hold an explicit `Membership` in an organization.

### 2.2 Canonical Permission Table

| Permission | SUPER_ADMIN | BUSINESS_OWNER | BUSINESS_ADMIN | HUB_MANAGER | DISPATCHER | DELIVERY_PARTNER | CUSTOMER |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `platform.manage` | Yes | - | - | - | - | - | - |
| `org.read` | - | Yes | Yes | Yes | Yes | - | - |
| `org.write` | - | Yes | Yes | - | - | - | - |
| `members.read` | - | Yes | Yes | Yes (Hub) | - | - | - |
| `members.write` | - | Yes | Yes | - | - | - | - |
| `apikeys.manage` | - | Yes | Yes | - | - | - | - |
| `billing.read` | - | Yes | Yes | - | - | - | - |
| `billing.manage` | - | Yes | - | - | - | - | - |
| `hubs.read` | - | Yes | Yes | Yes (Hub) | Yes | - | - |
| `hubs.write` | - | Yes | Yes | - | - | - | - |
| `zones.read` | - | Yes | Yes | Yes (Hub) | Yes | - | - |
| `zones.write` | - | Yes | Yes | - | - | - | - |
| `drivers.read` | - | Yes | Yes | Yes (Hub) | Yes | - | - |
| `drivers.manage` | - | Yes | Yes | Yes (Hub) | - | - | - |
| `drivers.self.manage` | - | - | - | - | - | Self | - |
| `deliveries.read` | - | Yes | Yes | Yes (Hub) | Yes (Hub/Org) | Assigned | Own |
| `deliveries.create` | - | Yes | Yes | Yes (Hub) | Yes | - | Own |
| `deliveries.cancel` | - | Yes | Yes | Yes (Hub) | Yes | - | Own |
| `deliveries.status.update` | - | Yes | Yes | Yes (Hub) | Yes | Assigned | - |
| `deliveries.rate` | - | - | - | - | - | - | Own |
| `dispatch.read` | - | Yes | Yes | Yes (Hub) | Yes | - | - |
| `dispatch.assign` | - | Yes | Yes | Yes (Hub) | Yes | - | - |
| `dispatch.offer.respond` | - | - | - | - | - | Assignee | - |
| `tracking.read` | - | Yes | Yes | Yes (Hub) | Yes | Assigned | Own |
| `tracking.location.write` | - | - | - | - | - | Active | - |
| `pod.submit` | - | - | - | - | - | Assigned | - |
| `pod.override` | - | Yes | Yes | Yes (Hub) | Yes | - | - |
| `analytics.read` | - | Yes | Yes | Yes (Hub) | Yes | Self | - |
| `notifications.read` | Own | Own | Own | Own | Own | Own | Own |

---

## 3. Authentication, Browser Sessions & Token Family Reuse Detection

1. **Password Hashing:** Argon2id (or bcrypt cost >= 12) with per-password salt.
2. **Access-Token Storage Strategy:**
   - Access JWT (`15m` expiry) is stored strictly **in memory** inside the Redux auth slice (`auth.accessToken`) in `apps/web` — **never** in `localStorage` or `sessionStorage`, eliminating XSS token theft via web storage.
   - On browser reload, the SPA executes one bootstrap `POST /api/v1/auth/refresh` using the `HttpOnly` cookie to rehydrate the in-memory access token and `/auth/me` session.
3. **Refresh-Cookie Path & Configuration:**
   - Implemented in `apps/api/src/core/utils/cookies.ts` (`dispatchos_refresh`, `HttpOnly`, `Path=/api/v1/auth`, `SameSite` configurable, `Secure` enabled in production).
   - Access tokens enforce HS256, `JWT_ISSUER`, `JWT_AUDIENCE`, `JWT_ACCESS_SECRET !== JWT_REFRESH_SECRET`, and `passwordChangedAt` invalidation.
   - `BUSINESS_ADMIN` cannot assign or modify `BUSINESS_OWNER` or peer `BUSINESS_ADMIN` memberships (`canActorAssignTenantRole` in `@dispatchos/shared`); nobody can assign `SUPER_ADMIN` via tenant endpoints.
   - Cookie name: `dispatchos_refresh`
   - Flags: `httpOnly: true`, `path: '/api/v1/auth'` (never transmitted on `/deliveries`, `/tracking`, or non-auth routes), `maxAge: 7d`.
   - SameSite & Secure: `sameSite: 'lax'`, `secure: false` in local HTTP dev (`localhost:5173` <-> `localhost:4000` are same-site); configurable via `COOKIE_SAME_SITE=none` and `COOKIE_SECURE=true` for cross-origin production deployments.
4. **CSRF & Origin Validation:**
   - General API routes use `Authorization: Bearer <token>` (not cookies), so they are immune to CSRF.
   - Cookie-reading auth endpoints (`/auth/refresh`, `/auth/logout`) enforce:
     1. `Origin` (or `Referer` fallback) matching `CORS_ORIGINS` whenever present.
     2. Custom header `x-dispatchos-csrf: 1` (requires CORS preflight, blocking simple cross-site HTML form POSTs).
5. **CORS & Credential Configuration:**
   - `cors({ origin: allowedOrigins, credentials: true, allowedHeaders: ['Content-Type', 'Authorization', 'x-request-id', 'x-api-key', 'idempotency-key', 'x-dispatchos-csrf'] })`.
   - Wildcard `*` origin is prohibited whenever `credentials: true` is active.
   - Frontend RTK Query `fetchBaseQuery` sets `credentials: 'include'` and attaches `x-dispatchos-csrf: 1` on refresh/logout calls.
6. **Concurrent Refresh-Request Handling (Single-Flight Mutex):**
   - `apps/web` RTK Query `baseQueryWithReauth` serializes refresh attempts through a single shared in-memory promise lock (`refreshPromise`).
   - If 5 API requests return `401` simultaneously, only **1** `POST /api/v1/auth/refresh` request fires; all 5 wait for that promise and retry with the new access token, preventing false token-reuse revocation races.
7. **Refresh Token Rotation, Logout & Reuse Detection:**
   - Persisted in `refreshTokens` as `sha256(rawToken)` linked to a `familyId`.
   - On `/auth/refresh`: mark valid token `revokedAt = now`, issue new token in the same `familyId` with `replacedByTokenHash`.
   - **Reuse Detection:** If a *previously revoked* refresh token is presented again, immediately revoke **all** tokens sharing that `familyId`, log `AUTH_TOKEN_REUSE` to `AuditLog`, clear the cookie, and return `401`.
   - **Logout (`POST /auth/logout`):** Revokes the current token's `familyId` and clears `dispatchos_refresh`.
   - **Logout All Devices (`POST /auth/logout-all`):** Revokes all active refresh token families for `userId` and clears `dispatchos_refresh`.

---

## 4. API Keys & Webhook Cryptographic Security

### 4.1 External Merchant API Keys (`x-api-key`)
- Format: `dsk_live_<prefix>_<random32bytes>`
- Plaintext shown **only once** at creation; database stores `sha256(rawKey)`.
- Combined with `idempotency-key` header backed by `idempotencyKeys` collection (24h TTL) to prevent duplicate delivery creation on retries.

### 4.2 Inbound Payment Webhooks (`POST /api/v1/webhooks/payments`)
- Validates `x-webhook-signature` header using `crypto.timingSafeEqual` against `HMAC-SHA256(rawBody, PAYMENT_WEBHOOK_SECRET)` + timestamp tolerance window (5 minutes) to prevent replay attacks.
- Checks `idempotencyKeys` by `event.id` before running the MongoDB transaction. Forged or missing signatures return `401`.

### 4.3 Outbound Tenant Webhooks
- Signed with tenant's configured secret (`x-dispatchos-signature: sha256=<hmac>`, `x-dispatchos-timestamp`, `x-dispatchos-event`).
- SSRF Mitigation: Rejects private/loopback IP ranges (`127.0.0.0/8`, `10.0.0.0/8`, `169.254.169.254`, `::1`) in production webhook URLs unless explicitly allowed in `NODE_ENV=development|test`.

---

## 5. POD OTP, Upload & GPS Anti-Abuse Controls

1. **OTP Security:**
   - 6-digit numeric OTP generated via `crypto.randomInt(100000, 1000000)`.
   - Stored as `sha256(otp + otpSalt)` for verification, plus a short-lived AES-256-GCM `otpCiphertext` (encrypted using `OTP_ENCRYPTION_KEY`, cleared immediately on verification or expiry) so the owning authenticated customer can view it at `GET /api/v1/deliveries/:id/otp`. Plaintext OTP is **never** stored in MongoDB.
   - **Public Tracking Isolation:** Unauthenticated `GET /api/v1/track/:trackingToken` and Socket.IO `delivery:status-updated` / `tracking:subscribe` events **never** include the OTP. Guest/B2B recipients receive the OTP solely via the verified `EmailService` notification channel.
   - Every failed verification atomically increments `otpAttempts`; at `>= 5` attempts, OTP verification locks (`423 Locked`) and requires an audited `pod.override` or OTP regeneration.
2. **File Upload Hardening:**
   - Memory-buffered upload capped at `5 MB`.
   - Validates actual file **magic bytes** (JPEG `FF D8 FF`, PNG `89 50 4E 47`, WebP `52 49 46 46 ... 57 45 42 50`), never trusting `Content-Type` or filename extension alone.
   - Stored under randomized UUID keys in MinIO/local storage.
3. **GPS Validation:**
   - Bounds check (`lat` `[-90, 90]`, `lng` `[-180, 180]`), timestamp freshness (`<= 120s`), and speed-jump anomaly flag (`> 180 km/h` implied between consecutive pings).
4. **Input & Mass-Assignment Protection:**
   - Every request body, query, and param passes through strict Zod schemas (`.strict()` or `.parse()` stripping unknown keys) before reaching services.
5. **Rate Limiting (Redis-backed):**
   - `/auth/login`, `/auth/register`, `/auth/forgot-password`: strict per-IP + per-email limits.
   - `/deliveries/:id/verify-otp`: strict per-IP + per-delivery limits.
   - `/tracking/location`: high-throughput driver-scoped limit (e.g., 1 req/sec sustained).
6. **Security Headers & Audit Trail:**
   - `helmet()`, strict CORS origin allowlist, `express-mongo-sanitize` / `$` key rejection, and immutable `AuditLog` persistence for sensitive mutations.
