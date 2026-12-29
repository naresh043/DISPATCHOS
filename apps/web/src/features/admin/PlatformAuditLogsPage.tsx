import { FileSearch, Search } from 'lucide-react';
import { useState } from 'react';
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
import { Input } from '@/shared/components/ui/Input';
import { normalizeApiError } from '@/shared/api/baseApi';
import { useGetPlatformAuditLogsQuery } from '@/shared/api/platformApi';

export function PlatformAuditLogsPage() {
  const [actionFilter, setActionFilter] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading, error } = useGetPlatformAuditLogsQuery({
    page,
    limit: 25,
    ...(actionFilter.trim() ? { action: actionFilter.trim() } : {}),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<FileSearch className="h-5 w-5" aria-hidden="true" />}
        title="Security Audit Logs"
        description="Immutable platform-wide log of authentication, RBAC, and organization governance events."
      />

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle as="h2">Recent Events</CardTitle>
              <CardDescription>
                {data ? `${data.total} event(s)` : 'Append-only ledger'}
              </CardDescription>
            </div>
            <div className="relative w-full sm:w-72">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <Input
                value={actionFilter}
                onChange={(e) => {
                  setActionFilter(e.target.value);
                  setPage(1);
                }}
                placeholder="Filter action (e.g. AUTH_TOKEN_REUSE)"
                className="pl-10 font-mono text-xs"
                aria-label="Filter audit action"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          ) : error ? (
            <Alert variant="danger">{normalizeApiError(error).message}</Alert>
          ) : !data || data.items.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No audit events found.</p>
          ) : (
            <div
              className="responsive-table-wrap"
              role="region"
              tabIndex={0}
              aria-label="Security audit logs table"
            >
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Action</th>
                    <th>Resource</th>
                    <th>Role</th>
                    <th>Request ID</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((log) => (
                    <tr key={log.id}>
                      <td className="whitespace-nowrap tabular-nums text-xs text-[var(--text-secondary)]">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td data-label="Action">
                        <Badge
                          variant={
                            log.action.includes('REUSE') ||
                            log.action.includes('SUSPEND') ||
                            log.action.includes('REVOKED')
                              ? 'danger'
                              : 'neutral'
                          }
                        >
                          {log.action}
                        </Badge>
                      </td>
                      <td data-label="Resource" className="font-mono text-xs">
                        {log.resourceType}:{log.resourceId.slice(-8)}
                      </td>
                      <td data-label="Role" className="text-xs font-medium">
                        {log.actorRole}
                      </td>
                      <td data-label="Request ID" className="font-mono text-xs text-[var(--text-muted)]">
                        {log.requestId.slice(0, 12)}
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
    </div>
  );
}
