import type { OrganizationDto, OrganizationStatus } from '@dispatchos/shared';
import { useState } from 'react';
import { useAppDispatch } from '@/app/hooks';
import { Alert } from '@/components/feedback/Alert';
import { Skeleton } from '@/components/feedback/Skeleton';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { pushToast } from '@/features/notifications/toastSlice';
import { normalizeApiError } from '@/services/api/baseApi';
import {
  useGetPlatformOrganizationsQuery,
  useUpdatePlatformOrganizationMutation,
} from '@/services/api/platformApi';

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
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Platform Organizations</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Approve, activate, inspect, or suspend tenant organizations.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle as="h2">All Tenants</CardTitle>
              <CardDescription>
                {data ? `${data.total} organization(s)` : 'Platform directory'}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search name or slug..."
                className="w-52"
                aria-label="Search organizations"
              />
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as OrganizationStatus | '');
                  setPage(1);
                }}
                aria-label="Filter by status"
                className="h-10 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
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
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--border-subtle)] text-xs uppercase text-[var(--text-muted)]">
                  <tr>
                    <th className="py-2 pr-4">Organization</th>
                    <th className="py-2 pr-4">Type</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {data.items.map((org) => (
                    <tr key={org.id}>
                      <td className="py-3 pr-4">
                        <p className="font-medium">{org.name}</p>
                        <p className="text-xs text-[var(--text-muted)]">{org.slug}</p>
                      </td>
                      <td className="py-3 pr-4">{org.organizationType}</td>
                      <td className="py-3 pr-4">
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
                      <td className="py-3 text-right">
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
