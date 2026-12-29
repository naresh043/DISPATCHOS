import { CheckCircle2, Pentagon, ShieldCheck, Truck, Zap } from 'lucide-react';
import type { ReactNode } from 'react';

interface AuthLayoutProps {
  children: ReactNode;
  maxWidthClass?: string;
}

const HIGHLIGHTS = [
  {
    Icon: ShieldCheck,
    text: 'Zero-trust multi-tenant RBAC with 29 canonical permissions',
  },
  {
    Icon: Pentagon,
    text: 'Interactive Leaflet hubs & GeoJSON polygon geofencing',
  },
  {
    Icon: Zap,
    text: '₹0 Redis-free stack on MongoDB Atlas M0, Render & Vercel',
  },
] as const;

export function AuthLayout({ children, maxWidthClass = 'max-w-md' }: AuthLayoutProps) {
  return (
    <div className="grid min-h-[calc(100dvh-4rem)] grid-cols-1 lg:grid-cols-12">
      {/* Left Brand Showcase (Desktop) */}
      <aside className="auth-showcase relative hidden flex-col justify-between overflow-hidden p-10 text-white lg:col-span-5 lg:flex xl:p-14">
        <div className="bg-dot-grid pointer-events-none absolute inset-0 opacity-30" aria-hidden="true" />

        <div className="relative space-y-6">
          <div className="inline-flex items-center gap-2.5 font-[family-name:var(--font-display)] text-lg font-extrabold tracking-tight">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-white ring-1 ring-white/20">
              <Truck className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>DispatchOS</span>
          </div>

          <div className="space-y-3 pt-6">
            <h2 className="font-[family-name:var(--font-display)] text-3xl font-extrabold leading-tight tracking-tight xl:text-4xl">
              Last-mile command, built for speed and precision.
            </h2>
            <p className="max-w-sm text-sm leading-relaxed text-slate-300">
              Manage delivery hubs, geofenced zones, riders, and team access from a
              single high-contrast operational control plane.
            </p>
          </div>
        </div>

        <ul className="relative space-y-3.5 text-sm text-slate-200">
          {HIGHLIGHTS.map(({ Icon, text }) => (
            <li key={text} className="flex items-start gap-3">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300">
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span>{text}</span>
            </li>
          ))}
        </ul>

        <div className="relative flex items-center gap-2 text-xs text-slate-400">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          <span>Argon2id · Rotating Refresh Cookies · Strict TypeScript</span>
        </div>
      </aside>

      {/* Right Form Area */}
      <div className="hero-mesh flex items-center justify-center px-4 py-10 sm:px-6 lg:col-span-7 lg:py-14">
        <div className={`w-full ${maxWidthClass}`}>{children}</div>
      </div>
    </div>
  );
}
