import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Compass,
  Database,
  Lock,
  MapPin,
  Pentagon,
  Radar,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Truck,
  Zap,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Alert } from '@/shared/components/feedback/Alert';
import { Skeleton } from '@/shared/components/feedback/Skeleton';
import { Badge } from '@/shared/components/ui/Badge';
import { buttonVariants } from '@/shared/components/ui/Button';
import { Card, CardContent } from '@/shared/components/ui/Card';
import { normalizeApiError } from '@/shared/api/baseApi';
import { useGetHealthQuery } from '@/shared/api/healthApi';

const PORTALS = [
  {
    Icon: Compass,
    tone: 'bg-indigo-500/12 text-indigo-600 dark:bg-indigo-400/15 dark:text-indigo-300',
    title: 'Business Command',
    tag: 'Live · Phase 3',
    description:
      'Hub networks, GeoJSON polygon zones, vehicle capacities, team RBAC, and dispatch operations.',
  },
  {
    Icon: Smartphone,
    tone: 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300',
    title: 'Driver Partner App',
    tag: 'Mobile-First',
    description:
      'Shift availability toggles, fleet profile, timed offer acceptance, GPS broadcast, and OTP POD.',
  },
  {
    Icon: Building2,
    tone: 'bg-amber-500/14 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300',
    title: 'Super Admin Console',
    tag: 'Live · Phase 2',
    description:
      'Tenant lifecycle governance, org approvals/suspensions, and immutable security audit logs.',
  },
  {
    Icon: MapPin,
    tone: 'bg-rose-500/12 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300',
    title: 'Customer & Live Track',
    tag: 'Phase 4 & 6',
    description:
      'Self-serve point-to-point booking, transparent zone quotes, and zero-PII live tracking links.',
  },
] as const;

const ENGINEERING_PILLARS = [
  {
    Icon: ShieldCheck,
    title: 'Zero-Trust Multi-Tenancy',
    description:
      'Every query scopes strictly to JWT-verified organizationId and hubId with 29 canonical RBAC permissions.',
  },
  {
    Icon: Lock,
    title: 'Argon2id + Refresh Reuse Guard',
    description:
      'In-memory access JWTs, single-flight RTK Query refresh mutex, HttpOnly cookies, and family revocation.',
  },
  {
    Icon: Pentagon,
    title: 'MongoDB 2dsphere Geofencing',
    description:
      'Closed GeoJSON polygon zones with $geoIntersects lookup, OSRM routing fallback, and minor-unit pricing.',
  },
  {
    Icon: Database,
    title: '₹0 Redis-Free Deployment',
    description:
      'Runs cleanly on MongoDB Atlas M0 + Render + Vercel/Netlify with clean adapter seams for Redis/BullMQ.',
  },
] as const;

export function HomePage() {
  const { data: health, isLoading, isError, error } = useGetHealthQuery();
  const normalizedError = isError ? normalizeApiError(error) : null;

  return (
    <div className="w-full">
      {/* Full-bleed Atmospheric Hero */}
      <section className="hero-mesh relative overflow-hidden border-b border-[var(--border-subtle)]">
        <div className="bg-dot-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />

        <div className="relative mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-12 lg:gap-10 lg:px-8 lg:py-24">
          {/* Left Copy Column */}
          <div className="space-y-7 lg:col-span-6">
            <div className="flex flex-wrap items-center gap-2.5">
              <Badge variant="info" className="gap-1.5 px-3 py-1">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                DispatchOS v0.2.0 · Multi-Tenant SaaS
              </Badge>
              {isLoading ? (
                <Badge variant="neutral">Checking API</Badge>
              ) : health ? (
                <Badge variant="success" className="gap-1.5 px-3 py-1">
                  <span className="status-pulse-dot h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                  Connected
                </Badge>
              ) : (
                <Badge variant="warning">API Offline</Badge>
              )}
            </div>

            <div className="space-y-4">
              <h1 className="font-[family-name:var(--font-display)] text-[clamp(2.1rem,1.4rem+2.5vw,3.5rem)] font-extrabold leading-[1.08] tracking-tight text-[var(--text-primary)]">
                One Platform.{' '}
                <span className="bg-gradient-to-r from-indigo-600 via-violet-600 to-emerald-600 bg-clip-text text-transparent dark:from-indigo-400 dark:via-violet-400 dark:to-emerald-400">
                  Every Delivery.
                </span>{' '}
                Complete Operational Control.
              </h1>
              <p className="max-w-xl text-base leading-relaxed text-[var(--text-secondary)] sm:text-lg">
                Command hubs, draw geofenced delivery zones, onboard riders, and run
                real-time fleet operations from one unified TypeScript platform —
                engineered to deploy at <strong className="font-semibold text-[var(--text-primary)]">₹0</strong>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                to="/login"
                className={buttonVariants({
                  variant: 'primary',
                  size: 'lg',
                  className: 'shadow-[var(--shadow-glow)]',
                })}
              >
                <span>Sign In</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to="/register"
                className={buttonVariants({ variant: 'outline', size: 'lg' })}
              >
                Create Account
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-1 text-xs font-medium text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                OpenStreetMap + Leaflet
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                ACID Multi-Tenancy
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                Strict TypeScript Monorepo
              </span>
            </div>
          </div>

          {/* Right Interactive Architecture Preview Graphic */}
          <div className="lg:col-span-6">
            <div className="relative overflow-hidden rounded-3xl border border-slate-700/60 bg-[#0b1222] p-5 text-slate-100 shadow-[0_24px_64px_-16px_rgba(15,23,42,0.55)] sm:p-6">
              {/* Top chrome bar */}
              <div className="mb-4 flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-300">
                    <Radar className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-xs font-bold leading-none text-white">
                      DispatchOS Grid Preview
                    </p>
                    <p className="mt-0.5 text-[10px] text-slate-400">
                      Architecture preview · Hub &amp; Geofence topology
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                  <span className="status-pulse-dot h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                  2dsphere
                </span>
              </div>

              {/* Stylized SVG City Grid + Geofence Polygons + Route Arc */}
              <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-[#070d1a]">
                <svg
                  viewBox="0 0 560 300"
                  className="h-auto w-full"
                  role="img"
                  aria-label="Illustrative dispatch hub and geofenced delivery zone topology"
                >
                  <defs>
                    <radialGradient id="hubGlowIndigo" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="#6366f1" stopOpacity="0.45" />
                      <stop offset="100%" stopColor="#6366f1" stopOpacity="0" />
                    </radialGradient>
                    <radialGradient id="hubGlowEmerald" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="#10b981" stopOpacity="0.4" />
                      <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
                    </radialGradient>
                    <pattern id="gridLines" width="32" height="32" patternUnits="userSpaceOnUse">
                      <path
                        d="M 32 0 L 0 0 0 32"
                        fill="none"
                        stroke="#1e293b"
                        strokeWidth="0.7"
                      />
                    </pattern>
                  </defs>

                  <rect width="560" height="300" fill="url(#gridLines)" />

                  {/* Geofence polygon 1 */}
                  <polygon
                    points="85,68 238,52 268,176 118,195 72,135"
                    fill="#6366f1"
                    fillOpacity="0.14"
                    stroke="#818cf8"
                    strokeWidth="2"
                  />
                  {/* Geofence polygon 2 */}
                  <polygon
                    points="302,118 468,94 495,212 346,248 282,190"
                    fill="#10b981"
                    fillOpacity="0.12"
                    stroke="#34d399"
                    strokeWidth="2"
                    strokeDasharray="6 4"
                  />

                  {/* Route corridor arcs */}
                  <path
                    d="M 168 122 Q 268 72 392 164"
                    fill="none"
                    stroke="#a5b4fc"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeDasharray="7 5"
                  />
                  <path
                    d="M 168 122 Q 214 218 392 164"
                    fill="none"
                    stroke="#34d399"
                    strokeWidth="1.75"
                    strokeOpacity="0.7"
                  />

                  {/* Glow halos */}
                  <circle cx="168" cy="122" r="46" fill="url(#hubGlowIndigo)" />
                  <circle cx="392" cy="164" r="44" fill="url(#hubGlowEmerald)" />

                  {/* Hub pins */}
                  <circle cx="168" cy="122" r="9" fill="#6366f1" stroke="#fff" strokeWidth="2.5" />
                  <circle cx="392" cy="164" r="9" fill="#10b981" stroke="#fff" strokeWidth="2.5" />

                  {/* Rider dots */}
                  <circle cx="242" cy="100" r="5" fill="#fbbf24" stroke="#070d1a" strokeWidth="2" />
                  <circle cx="322" cy="196" r="5" fill="#38bdf8" stroke="#070d1a" strokeWidth="2" />
                  <circle cx="136" cy="168" r="4.5" fill="#34d399" stroke="#070d1a" strokeWidth="2" />

                  {/* Crisp SVG labels */}
                  <g fontFamily="Inter, sans-serif" fontSize="11" fontWeight="600">
                    <rect x="108" y="84" width="96" height="22" rx="6" fill="#0f172a" stroke="#4f46e5" strokeOpacity="0.7" />
                    <text x="156" y="99" textAnchor="middle" fill="#e0e7ff">Zone A · Hub</text>

                    <rect x="334" y="126" width="110" height="22" rx="6" fill="#0f172a" stroke="#10b981" strokeOpacity="0.7" />
                    <text x="389" y="141" textAnchor="middle" fill="#d1fae5">Zone B · SLA</text>
                  </g>
                </svg>
              </div>

              {/* Capability strip */}
              <div className="mt-4 grid grid-cols-3 gap-2.5 text-center">
                <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-2.5 py-2.5">
                  <p className="font-[family-name:var(--font-display)] text-base font-bold text-white">
                    4
                  </p>
                  <p className="text-[10px] font-medium text-slate-400">Role Portals</p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-2.5 py-2.5">
                  <p className="font-[family-name:var(--font-display)] text-base font-bold text-indigo-300">
                    29
                  </p>
                  <p className="text-[10px] font-medium text-slate-400">RBAC Perms</p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-2.5 py-2.5">
                  <p className="font-[family-name:var(--font-display)] text-base font-bold text-emerald-300">
                    ₹0
                  </p>
                  <p className="text-[10px] font-medium text-slate-400">Cloud Cost</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-16 px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
        {/* Live API Health Strip */}
        <section aria-label="Backend connectivity status">
          <Card className="overflow-hidden border-[var(--border-subtle)]">
            <CardContent className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)]">
                  <Zap className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-[family-name:var(--font-display)] text-base font-bold">
                    Live Backend Status
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Real-time RTK Query probe to{' '}
                    <code className="rounded bg-[var(--bg-muted)] px-1.5 py-0.5 font-mono text-[11px]">
                      GET /api/v1/health
                    </code>
                  </p>
                </div>
              </div>

              {isLoading ? (
                <div className="flex gap-3">
                  <Skeleton className="h-10 w-28" />
                  <Skeleton className="h-10 w-28" />
                </div>
              ) : health ? (
                <dl className="grid grid-cols-3 gap-5 text-sm">
                  <div>
                    <dt className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Service
                    </dt>
                    <dd className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                      {health.service}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Env
                    </dt>
                    <dd className="text-xs font-semibold capitalize text-[var(--text-primary)]">
                      {health.environment}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Status
                    </dt>
                    <dd className="text-xs font-bold uppercase text-[var(--status-success)]">
                      {health.status}
                    </dd>
                  </div>
                </dl>
              ) : (
                <Alert variant="warning" className="sm:max-w-md">
                  {normalizedError?.message ??
                    'Start @dispatchos/api on port 4000 to verify live backend connectivity.'}
                </Alert>
              )}
            </CardContent>
          </Card>
        </section>

        {/* 4-Portal Ecosystem Grid */}
        <section aria-label="Application portals" className="space-y-6">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-bold uppercase tracking-widest text-[var(--accent-primary)]">
              Unified Ecosystem
            </p>
            <h2 className="font-[family-name:var(--font-display)] text-[clamp(1.5rem,1.2rem+1vw,2.1rem)] font-bold tracking-tight">
              Four role-tailored portals inside one SPA
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Built like modern quick-commerce platforms — crisp dispatch command for ops,
              thumb-friendly mobile controls for riders, and clean transparency for customers.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PORTALS.map(({ Icon, tone, title, tag, description }) => (
              <Card
                key={title}
                className="group flex flex-col justify-between p-5 transition-all duration-150 hover:-translate-y-0.5 hover:border-[var(--accent-primary)]/40 hover:shadow-[var(--shadow-md)]"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className={`flex h-11 w-11 items-center justify-center rounded-xl transition-transform duration-150 group-hover:scale-105 ${tone}`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <Badge variant={tag.startsWith('Live') ? 'success' : 'neutral'}>
                      {tag}
                    </Badge>
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="font-[family-name:var(--font-display)] text-base font-bold">
                      {title}
                    </h3>
                    <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                      {description}
                    </p>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </section>

        {/* Engineering Highlights */}
        <section aria-label="Architecture pillars" className="space-y-6">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-bold uppercase tracking-widest text-[var(--accent-secondary)]">
              Production Engineering
            </p>
            <h2 className="font-[family-name:var(--font-display)] text-[clamp(1.5rem,1.2rem+1vw,2.1rem)] font-bold tracking-tight">
              Built for real security, scale, and zero cost
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {ENGINEERING_PILLARS.map(({ Icon, title, description }) => (
              <Card
                key={title}
                className="flex items-start gap-4 p-5 transition-colors hover:border-[var(--border-strong)]"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-[family-name:var(--font-display)] text-sm font-bold">
                    {title}
                  </h3>
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    {description}
                  </p>
                </div>
              </Card>
            ))}
          </div>
        </section>

        {/* Closing CTA Banner */}
        <section className="auth-showcase relative overflow-hidden rounded-3xl px-6 py-10 text-white shadow-[var(--shadow-md)] sm:px-10 sm:py-12">
          <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div className="max-w-xl space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-emerald-300">
                <Truck className="h-4 w-4" aria-hidden="true" />
                Ready to inspect
              </div>
              <h2 className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight sm:text-3xl">
                Explore the live Command Center
              </h2>
              <p className="text-sm text-slate-300">
                Sign in with your organization account or spin up a fresh workspace in seconds
                with MongoDB Atlas M0 free tier.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                to="/register"
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-white px-5 text-sm font-bold text-slate-950 transition-colors hover:bg-indigo-50"
              >
                <span>Get Started Free</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to="/login"
                className="inline-flex h-11 items-center rounded-xl border border-white/25 bg-white/10 px-5 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/20"
              >
                Open Sign In
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
