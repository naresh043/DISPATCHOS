import { useState } from 'react';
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
import { Input } from '@/components/ui/Input';
import { normalizeApiError } from '@/services/api/baseApi';
import { useGetPlatformAuditLogsQuery } from '@/services/api/platformApi';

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
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Security Audit Logs</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Immutable platform-wide log of authentication, RBAC, and organization governance events.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle as="h2">Recent Events</CardTitle>
              <CardDescription>
                {data ? `${data.total} event(s)` : 'Append-only ledger'}
              </CardDescription>
            </div>
            <Input
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
              placeholder="Filter action (e.g. AUTH_TOKEN_REUSE)"
              className="w-72"
              aria-label="Filter audit action"
            />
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
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--border-subtle)] text-xs uppercase text-[var(--text-muted)]">
                  <tr>
                    <th className="py-2 pr-4">Timestamp</th>
                    <th className="py-2 pr-4">Action</th>
                    <th className="py-2 pr-4">Resource</th>
                    <th className="py-2 pr-4">Role</th>
                    <th className="py-2">Request ID</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {data.items.map((log) => (
                    <tr key={log.id}>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-xs text-[var(--text-secondary)]">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-4">
                        <Badge
                          variant={
                            log.action.includes('REUSE') || log.action.includes('SUSPEND')
                              ? 'danger'
                              : 'neutral'
                          }
                        >
                          {log.action}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-4 text-xs">
                        {log.resourceType}:{log.resourceId.slice(-8)}
                      </td>
                      <td className="py-2.5 pr-4 text-xs">{log.actorRole}</td>
                      <td className="py-2.5 font-mono text-xs text-[var(--text-muted)]">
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
