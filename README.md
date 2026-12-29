# DispatchOS

Multi-tenant B2B last-mile delivery, fleet dispatch, and live tracking SaaS monorepo (*One Platform. Every Delivery. Complete Operational Control.*).

> **Project Status:** v0.5.0 — Phases 0–5 + Premium Responsive Command Center UI complete on a **₹0 Redis-free default** (MongoDB Atlas M0 / local `rs0` + single-instance Node/Express + React/Vite/Leaflet). Redis/BullMQ remains optional behind `REDIS_ENABLED=false` adapter interfaces (`OfferTimeoutWorker` uses MongoDB polling for 45s offer expiries).

## Monorepo Structure

```text
DISPATCHOS/
├── apps/
│   ├── api/            # Backend API service
│   └── web/            # Frontend web application
├── packages/
│   └── shared/         # Shared package (@dispatchos/shared)
├── docker/             # Container assets & configuration
├── docs/               # Product, architecture, API, database, security & setup docs
├── docker-compose.yml
├── pnpm-workspace.yaml
└── tsconfig.base.json
```

## Requirements

- **Node.js:** `>= 20.0.0`
- **pnpm:** `>= 9.0.0`

## Getting Started

1. Copy `.env.example` to `.env` and configure local environment values.
2. Follow the step-by-step setup guide in [`docs/LOCAL_DEV_SETUP.md`](docs/LOCAL_DEV_SETUP.md) (includes Docker and non-Docker options).
3. Install dependencies and start the workspace:

```bash
pnpm install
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
