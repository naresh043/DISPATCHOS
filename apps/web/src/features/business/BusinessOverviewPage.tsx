import { Building2, Settings, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PERMISSIONS, hasPermissionInList } from '@dispatchos/shared';
import { useAppSelector } from '@/app/hooks';
import { Badge } from '@/components/ui/Badge';
import { buttonVariants } from '@/components/ui/Button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/Card';

export function BusinessOverviewPage() {
  const session = useAppSelector((state) => state.auth.session);
  const org = session?.activeOrganization;
  const canReadMembers = session
    ? hasPermissionInList(session.permissions, PERMISSIONS.MEMBERS_READ)
    : false;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">
              {org?.name ?? 'Business Workspace'}
            </h1>
            {org ? (
              <Badge variant={org.status === 'ACTIVE' ? 'success' : 'warning'}>
                {org.status}
              </Badge>
            ) : null}
          </div>
          <p className="text-sm text-[var(--text-secondary)]">
            Workspace overview placeholder — hubs, zones, drivers, deliveries, and dispatch arrive in Phases 3–5.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="border-b-0">
            <Building2 className="mb-1 h-5 w-5 text-[var(--accent-primary)]" aria-hidden="true" />
            <CardTitle as="h2">Active Organization</CardTitle>
            <CardDescription>
              {org ? `${org.slug} · Role: ${org.role}` : 'No active organization selected.'}
            </CardDescription>
          </CardHeader>
        </Card>

        <Card className="flex flex-col justify-between">
          <CardHeader className="border-b-0">
            <Settings className="mb-1 h-5 w-5 text-[var(--accent-primary)]" aria-hidden="true" />
            <CardTitle as="h2">Organization Settings</CardTitle>
            <CardDescription>
              Configure profile, operating hours, currency, timezone, and POD rules.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link to="/app/settings" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              Manage Settings
            </Link>
          </CardContent>
        </Card>

        {canReadMembers ? (
          <Card className="flex flex-col justify-between">
            <CardHeader className="border-b-0">
              <Users className="mb-1 h-5 w-5 text-[var(--accent-primary)]" aria-hidden="true" />
              <CardTitle as="h2">Team &amp; RBAC</CardTitle>
              <CardDescription>
                View team members, invite staff, and manage role assignments.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Link to="/app/team" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                Manage Team
              </Link>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
