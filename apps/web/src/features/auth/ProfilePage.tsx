import { LogOut, ShieldCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Alert } from '@/components/feedback/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/Card';
import { pushToast } from '@/features/notifications/toastSlice';
import {
  useLogoutAllMutation,
  useLogoutMutation,
  useSwitchOrgMutation,
} from '@/services/api/authApi';
import { normalizeApiError } from '@/services/api/baseApi';

export function ProfilePage() {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const session = useAppSelector((state) => state.auth.session);
  const [logout, { isLoading: isLoggingOut }] = useLogoutMutation();
  const [logoutAll, { isLoading: isLoggingOutAll }] = useLogoutAllMutation();
  const [switchOrg, { isLoading: isSwitching, error: switchError }] =
    useSwitchOrgMutation();

  if (!session) return null;

  const handleSwitchOrg = async (organizationId: string) => {
    try {
      await switchOrg({ organizationId }).unwrap();
      dispatch(
        pushToast({
          title: 'Organization switched',
          variant: 'success',
        })
      );
    } catch {
      // Displayed via switchError
    }
  };

  const handleLogout = async () => {
    await logout().unwrap().catch(() => {});
    navigate('/login', { replace: true });
  };

  const handleLogoutAll = async () => {
    await logoutAll().unwrap().catch(() => {});
    navigate('/login', { replace: true });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Account Profile</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Manage your session, active workspace, and permissions.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={handleLogout}
            isLoading={isLoggingOut}
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Sign out</span>
          </Button>
          <Button
            variant="danger"
            onClick={handleLogoutAll}
            isLoading={isLoggingOutAll}
          >
            Sign out all devices
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle as="h2">Identity</CardTitle>
            <CardDescription>Verified account metadata from JWT session.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-[var(--text-muted)]">Name</dt>
                <dd className="font-medium">{session.user.name}</dd>
              </div>
              <div>
                <dt className="text-[var(--text-muted)]">Email</dt>
                <dd className="font-medium">{session.user.email}</dd>
              </div>
              <div>
                <dt className="text-[var(--text-muted)]">Global Role</dt>
                <dd className="mt-0.5">
                  <Badge variant={session.user.globalRole === 'SUPER_ADMIN' ? 'info' : 'neutral'}>
                    {session.user.globalRole}
                  </Badge>
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-muted)]">Tenant Role</dt>
                <dd className="mt-0.5">
                  <Badge variant="neutral">{session.tenantRole ?? 'None'}</Badge>
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle as="h2">Organizations</CardTitle>
            <CardDescription>
              Switch between organizations where you hold an active membership.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {switchError ? (
              <Alert variant="danger">{normalizeApiError(switchError).message}</Alert>
            ) : null}
            {session.availableOrganizations.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">
                You do not belong to any active organization yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {session.availableOrganizations.map((org) => {
                  const isActive = org.id === session.activeOrganizationId;
                  return (
                    <li
                      key={org.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] px-3 py-2.5 text-sm"
                    >
                      <div>
                        <p className="font-medium">{org.name}</p>
                        <p className="text-xs text-[var(--text-muted)]">
                          {org.slug} · {org.role}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={org.status === 'ACTIVE' ? 'success' : 'warning'}
                        >
                          {org.status}
                        </Badge>
                        {isActive ? (
                          <Badge variant="info">Active</Badge>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={org.status === 'SUSPENDED' || isSwitching}
                            onClick={() => handleSwitchOrg(org.id)}
                          >
                            Switch
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
            <CardTitle as="h2">Effective Permissions</CardTitle>
          </div>
          <CardDescription>
            Resolved from @dispatchos/shared RBAC matrix (enforced server-side).
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {session.permissions.map((perm) => (
            <Badge key={perm} variant="neutral">
              {perm}
            </Badge>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
