import { Layers, ShieldCheck, Zap } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Alert } from '@/components/feedback/Alert';
import { Skeleton } from '@/components/feedback/Skeleton';
import { Badge } from '@/components/ui/Badge';
import { buttonVariants } from '@/components/ui/Button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/Card';
import { normalizeApiError } from '@/services/api/baseApi';
import { useGetHealthQuery } from '@/services/api/healthApi';

export function HomePage() {
  const { data: health, isLoading, isError, error } = useGetHealthQuery();
  const normalizedError = isError ? normalizeApiError(error) : null;

  return (
    <div className="space-y-8">
      <section className="flex flex-col justify-between gap-6 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-sm)] sm:flex-row sm:items-center sm:p-8">
        <div className="max-w-2xl space-y-3">
          <Badge variant="info">Phase 1.4 Foundation</Badge>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            One Platform. Every Delivery. Complete Operational Control.
          </h1>
          <p className="text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
            DispatchOS frontend foundation built with React, Vite, strict TypeScript,
            Redux Toolkit, RTK Query, Tailwind CSS, and shared contracts from{' '}
            <code className="rounded bg-[var(--bg-muted)] px-1.5 py-0.5 text-xs">
              @dispatchos/shared
            </code>
            .
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap gap-3">
          <Link to="/login" className={buttonVariants({ variant: 'primary' })}>
            Sign In
          </Link>
          <Link to="/register" className={buttonVariants({ variant: 'outline' })}>
            Create Account
          </Link>
        </div>
      </section>

      <section aria-label="Backend connectivity status">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <div>
                <CardTitle as="h2">API Foundation Health</CardTitle>
                <CardDescription>
                  Live RTK Query check against Phase 1.3{' '}
                  <code className="text-xs">GET /api/v1/health</code>
                </CardDescription>
              </div>
              {isLoading ? (
                <Badge variant="neutral">Checking</Badge>
              ) : health ? (
                <Badge variant="success">Connected</Badge>
              ) : (
                <Badge variant="warning">Offline</Badge>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-4 w-56" />
                <Skeleton className="h-4 w-40" />
              </div>
            ) : health ? (
              <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-[var(--text-muted)]">Service</dt>
                  <dd className="font-medium">{health.service}</dd>
                </div>
                <div>
                  <dt className="text-[var(--text-muted)]">Environment</dt>
                  <dd className="font-medium">{health.environment}</dd>
                </div>
                <div>
                  <dt className="text-[var(--text-muted)]">Status</dt>
                  <dd className="font-medium uppercase">{health.status}</dd>
                </div>
              </dl>
            ) : (
              <Alert variant="warning" title="API server not reachable locally">
                {normalizedError?.message ??
                  'Start @dispatchos/api on port 4000 to see live backend health status.'}
              </Alert>
            )}
          </CardContent>
        </Card>
      </section>

      <section
        aria-label="Architecture pillars"
        className="grid grid-cols-1 gap-4 md:grid-cols-3"
      >
        <Card>
          <CardHeader className="border-b-0">
            <Layers className="mb-1 h-5 w-5 text-[var(--accent-primary)]" aria-hidden="true" />
            <CardTitle as="h2">Shared Contracts</CardTitle>
            <CardDescription>
              Zero duplicate permissions, error codes, or validation rules across apps.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader className="border-b-0">
            <ShieldCheck className="mb-1 h-5 w-5 text-[var(--accent-primary)]" aria-hidden="true" />
            <CardTitle as="h2">Multi-Portal Ready</CardTitle>
            <CardDescription>
              Modular router structure prepared for Admin, Business, Driver, and Customer portals.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader className="border-b-0">
            <Zap className="mb-1 h-5 w-5 text-[var(--accent-primary)]" aria-hidden="true" />
            <CardTitle as="h2">Theme &amp; Accessibility</CardTitle>
            <CardDescription>
              Centralized light/dark design tokens with system preference detection and keyboard support.
            </CardDescription>
          </CardHeader>
        </Card>
      </section>
    </div>
  );
}
