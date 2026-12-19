# DispatchOS — Windows Local Development Setup Guide

This guide walks you step-by-step through setting up **DispatchOS** on **Windows 10/11**, explains every infrastructure tool used, and provides a full **non-Docker fallback** if Docker Desktop cannot be installed on your machine.

---

## 1. Understanding the Local Stack (Beginner Guide)

### 1.1 `pnpm` Workspaces
- **What it is:** A fast Node.js package manager (`pnpm`) with built-in monorepo ("workspace") support.
- **Why DispatchOS needs it:** DispatchOS has three packages (`apps/web`, `apps/api`, and `packages/shared`) that share TypeScript types, Zod schemas, and state machines without duplicating code or publishing to npm.
- **How it works:** `pnpm-workspace.yaml` links `packages/shared` directly into `apps/api` and `apps/web` via `workspace:*`, while storing downloaded packages once in a global store to save disk space.
- **How you use it:** Run commands from the repo root (`pnpm install`, `pnpm dev`, `pnpm typecheck`, `pnpm test`, `pnpm build`).

### 1.2 Docker & Docker Compose
- **What it is:** Docker runs software inside lightweight isolated boxes called **containers**. Docker Compose reads `docker-compose.yml` to start and wire together multiple containers with one command.
- **Why DispatchOS needs it:** Instead of manually installing and configuring MongoDB, Redis, S3 object storage, and an SMTP email server on Windows, one command starts the exact same stack for every developer.
- **How it works:** `docker-compose.yml` defines 4 services (`mongo`, `redis`, `minio`, `mailpit`) plus a one-time setup helper (`minio-init`) and named volumes so your database data persists across restarts.
- **How you use it:**
  - Start services: `docker compose up -d` (or `pnpm docker:up`)
  - Check status: `docker compose ps`
  - View logs: `docker compose logs -f`
  - Stop services (keeps data): `docker compose down`

### 1.3 MongoDB 7 Single-Node Replica Set (`rs0`)
- **What it is:** MongoDB configured in "Replica Set" mode (even with 1 node).
- **Why DispatchOS needs it:** Multi-document ACID **transactions** (`session.withTransaction(...)`) in MongoDB require a replica set oplog. DispatchOS uses transactions when creating a delivery + incrementing plan usage, assigning a driver atomically, and processing billing webhooks + invoices.
- **How it works:** `docker-compose.yml` boots `mongo:7` with `--replSet rs0`, and `docker/mongo-init.js` + the healthcheck run `rs.initiate(...)` automatically.
- **How you use it:** Connect using `MONGODB_URI=mongodb://localhost:27017/dispatchos?replicaSet=rs0&directConnection=true`.

### 1.4 Redis 7
- **What it is:** An ultra-fast in-memory key-value data store.
- **Why DispatchOS needs it:**
  1. **BullMQ Background Queues:** Powers the 45-second dispatch offer timeout timer, webhook retries, and async emails.
  2. **Distributed Locks:** Prevents two concurrent dispatch requests from assigning the same delivery to two drivers.
  3. **Live Driver GPS Cache:** Stores each driver's latest `{ lat, lng, heading, speed }` with a 10-minute TTL without hammering MongoDB on every ping.
  4. **Socket.IO Pub/Sub & Rate Limiting:** Shares real-time events and protects `/auth/*` and `/verify-otp`.
- **How it works:** Runs on `localhost:6379` with AOF persistence enabled.
- **How you use it:** Keep it running via Docker (or WSL2/Memurai); inspect keys anytime with `docker exec -it dispatchos-redis redis-cli`.

### 1.5 MinIO (S3-Compatible Object Storage)
- **What it is:** Self-hosted Amazon S3-compatible file server.
- **Why DispatchOS needs it:** Proof of Delivery (POD) photos and customer digital signatures should not be stored inside MongoDB documents.
- **How it works:** `apps/api` talks to MinIO through a clean `StorageService` interface (using the AWS S3 SDK). In production, you can swap to Cloudflare R2 or AWS S3 simply by changing `.env`.
- **How you use it:** MinIO API runs on `http://localhost:9000` and the web console is at `http://localhost:9001` (login: `dispatchos_minio` / `dispatchos_minio_secret`). The bucket `dispatchos-pod` is created automatically.

### 1.6 Mailpit (Local Email Capture)
- **What it is:** A fake SMTP email server with a built-in web inbox.
- **Why DispatchOS needs it:** Tests password resets, team invitations, and delivery notifications for free without spamming real email addresses or configuring paid SMTP providers.
- **How it works:** `apps/api` sends emails via Nodemailer to `localhost:1025`. Mailpit catches every email and displays it in a browser inbox.
- **How you use it:** Open `http://localhost:8025` in your browser to read any email sent by DispatchOS.

---

## 2. Step-by-Step Windows Setup (Recommended Path with Docker)

### Step 1: Verify Node.js (Already Installed)
Open **PowerShell** and check:
```powershell
node -v
# Expected: v20.x or newer (verified on this machine: v26.14.0)
```

### Step 2: Install `pnpm`
Install `pnpm` globally using `npm` (or `winget`):
```powershell
npm install -g pnpm
pnpm -v
```
*(If PowerShell blocks `pnpm` with an execution policy error, run once in PowerShell as current user: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.)*

### Step 3: Install Docker Desktop for Windows
1. Enable **WSL 2** (Windows Subsystem for Linux) if not already enabled. Open PowerShell **as Administrator**:
   ```powershell
   wsl --install
   ```
   *(Reboot Windows if prompted.)*
2. Download and install **Docker Desktop for Windows** from https://www.docker.com/products/docker-desktop/ (or via winget: `winget install -e --id Docker.DockerDesktop`).
3. Launch **Docker Desktop** from the Start Menu and wait until the bottom-left status indicator says **Engine running**.
4. Verify in a new PowerShell window:
   ```powershell
   docker --version
   docker compose version
   ```

### Step 4: Configure Environment & Start Infrastructure
From `c:\git_clones\DISPATCHOS`:
```powershell
Copy-Item .env.example .env
docker compose up -d
docker compose ps
```
Wait ~15–20 seconds on first startup so MongoDB initializes `rs0` and `minio-init` creates `dispatchos-pod`. Verify:
- `dispatchos-mongo`: `healthy`
- `dispatchos-redis`: `healthy`
- `dispatchos-minio`: `healthy`
- `dispatchos-mailpit`: `running` (`http://localhost:8025`)

---

## 3. Documented Alternative (If Docker Desktop Is Unavailable)

## 3b. Running Live MongoDB Replica-Set Integration Tests (Next Laptop)

Once MongoDB `rs0` (Docker Compose or MongoDB Atlas M0) is running:
```powershell
$env:TEST_MONGODB_URI="mongodb://localhost:27017/dispatchos_phase2_test?replicaSet=rs0&directConnection=true"
pnpm --filter @dispatchos/api test:integration
```
*(Never place real Atlas credentials inside `.env.example`; keep them strictly in gitignored `.env` or your shell environment.)*

If you cannot install Docker Desktop (for example, corporate policy, low RAM, or virtualization disabled in BIOS), you can still run **100% of DispatchOS functionality** on Windows using the adapters and native tools below:

### Option A: MongoDB (Required Replica Set `rs0`)
Choose **either**:
1. **Free Cloud — MongoDB Atlas M0 (Easiest):**
   - Create a free M0 cluster at https://www.mongodb.com/cloud/atlas (already a replica set, supports transactions & `2dsphere`).
   - Whitelist your IP and set `MONGODB_URI=mongodb+srv://<user>:<pass>@<cluster>.mongodb.net/dispatchos?retryWrites=true&w=majority` in `.env`.
2. **Local Native Windows — MongoDB Community Server:**
   - Install MongoDB Community Server + `mongosh` for Windows.
   - Edit `mongod.cfg` (or start with `--replSet rs0`), restart the MongoDB service, and run once in `mongosh`:
     ```javascript
     rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "localhost:27017" }] })
     ```
   - Set `MONGODB_URI=mongodb://localhost:27017/dispatchos?replicaSet=rs0&directConnection=true`.

### Option B: Redis (Required for BullMQ, Locks & Live GPS)
Choose **either**:
1. **WSL2 Ubuntu (Recommended non-Docker Redis):**
   ```bash
   sudo apt update && sudo apt install -y redis-server
   sudo service redis-server start
   redis-cli ping   # returns PONG
   ```
   `REDIS_URL=redis://localhost:6379` works directly from Windows PowerShell!
2. **Memurai Developer Edition (Native Windows Redis-compatible):**
   - Install Memurai (https://www.memurai.com/) -> listens on `localhost:6379`.

### Option C: Object Storage (Replacing MinIO)
Set in `.env`:
```dotenv
STORAGE_DRIVER=local
LOCAL_UPLOAD_DIR=./uploads
```
`LocalDiskStorageAdapter` implements the exact same `StorageService` interface (including 5MB size limit and magic-byte validation), writing POD photos and signatures to `apps/api/uploads/`.

### Option D: Email Capture (Replacing Mailpit)
Set in `.env`:
```dotenv
EMAIL_DRIVER=console
```
`ConsoleEmailAdapter` implements the exact same `EmailService` interface, logging full transactional email metadata, OTP/reset links, and writing rendered HTML previews to `apps/api/logs/emails/` so you can open them in any browser.
