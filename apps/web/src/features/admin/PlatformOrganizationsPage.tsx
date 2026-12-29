import type { OrganizationDto, OrganizationStatus } from '@dispatchos/shared';
import { Building2, Search } from 'lucide-react';
import { useState } from 'react';
import { useAppDispatch } from '@/app/hooks';
import { Alert } from '@/shared/components/feedback/Alert';
import { Skeleton } from '@/shared/components/feedback/Skeleton';
import { PageHeader } from '@/shared/components/layout/PageHeader';
import { Badge } from '@/shared/components/ui/Badge';
import { Button } from '@/shared/components/ui/Button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/Card';
import { Dialog } from '@/shared/components/ui/Dialog';
import { Input } from '@/shared/components/ui/Input';
import { pushToast } from '@/shared/notifications/toastSlice';
import { normalizeApiError } from '@/shared/api/baseApi';
import {
  useGetPlatformOrganizationsQuery,
  useUpdatePlatformOrganizationMutation,
} from '@/shared/api/platformApi';

export function PlatformOrganizationsPage() {
  const dispatch = useAppDispatch();
  const [statusFilter, setStatusFilter] = useState<OrganizationStatus | ''>('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedOrg, setSelectedOrg] = useState<OrganizationDto | null>(null);

  const { data, isLoading, error } = useGetPlatformOrganizationsQuery({
    page,
    limit: 20,
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(search.trim() ? { search: search.trim() } : {}),
  });

  const [updateStatus, { isLoading: isUpdating, error: updateError }] =
    useUpdatePlatformOrganizationMutation();

  const handleStatusChange = async (
    orgId: string,
    status: OrganizationStatus
  ) => {
    try {
      const updated = await updateStatus({
        id: orgId,
        body: { status, reason: `Platform admin set status to ${status}` },
      }).unwrap();
      dispatch(
        pushToast({
          title: `${updated.name} set to ${updated.status}`,
          variant: 'success',
        })
      );
      setSelectedOrg(updated);
    } catch {
      // Displayed via updateError
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<Building2 className="h-5 w-5" aria-hidden="true" />}
        title="Platform Organizations"
        description="Approve, activate, inspect, or suspend tenant organizations across DispatchOS."
      />

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle as="h2">All Tenants</CardTitle>
              <CardDescription>
                {data ? `${data.total} organization(s)` : 'Platform directory'}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-56">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <Input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search name or slug..."
                  className="pl-10"
                  aria-label="Search organizations"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as OrganizationStatus | '');
                  setPage(1);
                }}
                aria-label="Filter by status"
                className="h-10 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
              >
                <option value="">All statuses</option>
                <option value="PENDING">PENDING</option>
                <option value="ACTIVE">ACTIVE</option>
                <option value="SUSPENDED">SUSPENDED</option>
              </select>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {updateError ? (
            <Alert variant="danger">{normalizeApiError(updateError).message}</Alert>
          ) : null}

          {isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : error ? (
            <Alert variant="danger">{normalizeApiError(error).message}</Alert>
          ) : !data || data.items.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">
              No organizations match the current filter.
            </p>
          ) : (
            <div
              className="responsive-table-wrap"
              role="region"
              tabIndex={0}
              aria-label="Platform organizations table"
            >
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>Organization</th>
                    <th>Type</th>
                    <th>Status</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((org) => (
                    <tr key={org.id}>
                      <td>
                        <div>
                          <p className="font-semibold text-[var(--text-primary)]">{org.name}</p>
                          <p className="font-mono text-xs text-[var(--text-muted)]">{org.slug}</p>
                        </div>
                      </td>
                      <td data-label="Type">{org.organizationType}</td>
                      <td data-label="Status">
                        <Badge
                          variant={
                            org.status === 'ACTIVE'
                              ? 'success'
                              : org.status === 'PENDING'
                                ? 'info'
                                : 'danger'
                          }
                        >
                          {org.status}
                        </Badge>
                      </td>
                      <td data-label="Actions" className="text-right">
                        <div className="inline-flex flex-wrap justify-end gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setSelectedOrg(org)}
                          >
                            Details
                          </Button>
                          {org.status !== 'ACTIVE' ? (
                            <Button
                              size="sm"
                              disabled={isUpdating}
                              onClick={() => handleStatusChange(org.id, 'ACTIVE')}
                            >
                              {org.status === 'PENDING' ? 'Approve' : 'Activate'}
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={isUpdating}
                              onClick={() => handleStatusChange(org.id, 'SUSPENDED')}
                            >
                              Suspend
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {data && data.totalPages > 1 ? (
            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <span className="text-xs text-[var(--text-secondary)]">
                Page {data.page} of {data.totalPages}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= data.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(selectedOrg)}
        onClose={() => setSelectedOrg(null)}
        title={selectedOrg?.name ?? 'Organization Details'}
        description={selectedOrg?.slug}
        footer={
          <Button variant="outline" onClick={() => setSelectedOrg(null)}>
            Close
          </Button>
        }
      >
        {selectedOrg ? (
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-[var(--text-muted)]">Status</dt>
              <dd className="font-medium">{selectedOrg.status}</dd>
            </div>
            <div>
              <dt className="text-[var(--text-muted)]">Type</dt>
              <dd className="font-medium">{selectedOrg.organizationType}</dd>
            </div>
            <div>
              <dt className="text-[var(--text-muted)]">Contact Email</dt>
              <dd className="font-medium">{selectedOrg.contactEmail ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-[var(--text-muted)]">Currency / TZ</dt>
              <dd className="font-medium">
                {selectedOrg.settings.currency} · {selectedOrg.settings.timezone}
              </dd>
            </div>
          </dl>
        ) : null}
      </Dialog>
    </div>
  );
}
