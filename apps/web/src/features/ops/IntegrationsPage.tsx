import { Code2, Copy, KeyRound, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useAppDispatch } from '@/app/hooks';
import { webEnv } from '@/app/env';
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
import { Label } from '@/shared/components/ui/Label';
import { pushToast } from '@/shared/notifications/toastSlice';
import { normalizeApiError } from '@/shared/api/baseApi';
import {
  useCreateApiKeyMutation,
  useGetApiKeysQuery,
  useRevokeApiKeyMutation,
  type ApiKeyPublicDto,
  type CreateApiKeyResponseDto,
} from '@/shared/api/deliveryApi';

function buildSampleCurl(): string {
  const apiBase = webEnv.VITE_API_BASE_URL.replace(/\/+$/, '');
  const fullBase =
    apiBase.startsWith('http://') || apiBase.startsWith('https://')
      ? apiBase
      : typeof window !== 'undefined'
        ? `${window.location.origin}${apiBase}`
        : `http://localhost:4000${apiBase}`;

  return `curl -X POST ${fullBase}/integrations/deliveries \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: dsk_live_YOUR_KEY_HERE" \\
  -H "idempotency-key: merchant-order-1001" \\
  -d '{
    "externalReferenceId": "ERP-1001",
    "pickup": {
      "address": "100 Feet Road, Indiranagar",
      "contactName": "Store Dispatch",
      "contactPhone": "+91 9876543210",
      "location": { "type": "Point", "coordinates": [77.6408, 12.9784] }
    },
    "dropoff": {
      "address": "80 Feet Road, Koramangala",
      "contactName": "Customer Name",
      "contactPhone": "+91 9876543211",
      "location": { "type": "Point", "coordinates": [77.6245, 12.9352] }
    },
    "package": { "description": "Parcel box", "weightKg": 1.2, "priority": "EXPRESS" },
    "paymentMethod": "PREPAID"
  }'`;
}

export function IntegrationsPage() {
  const dispatch = useAppDispatch();
  const sampleCurl = useMemo(() => buildSampleCurl(), []);
  const [createOpen, setCreateOpen] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<ApiKeyPublicDto | null>(null);
  const [createdSecret, setCreatedSecret] = useState<CreateApiKeyResponseDto | null>(null);
  const [name, setName] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');

  const { data: keys, isLoading, error } = useGetApiKeysQuery();
  const [createApiKey, { isLoading: isCreating, error: createError }] =
    useCreateApiKeyMutation();
  const [revokeApiKey, { isLoading: isRevoking }] = useRevokeApiKeyMutation();

  const copy = (value: string, label: string) => {
    void navigator.clipboard?.writeText(value);
    dispatch(pushToast({ title: `${label} copied`, variant: 'success' }));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await createApiKey({
        name: name.trim(),
        scopes: ['deliveries:write', 'deliveries:read'],
        webhookUrl: webhookUrl.trim() ? webhookUrl.trim() : null,
      }).unwrap();
      setCreatedSecret(res);
      setCreateOpen(false);
      setName('');
      setWebhookUrl('');
    } catch {
      // Displayed via createError
    }
  };

  const handleRevoke = async () => {
    if (!revokeTarget) return;
    try {
      await revokeApiKey(revokeTarget.id).unwrap();
      dispatch(pushToast({ title: 'API key revoked', variant: 'info' }));
      setRevokeTarget(null);
    } catch (err) {
      dispatch(pushToast({ title: normalizeApiError(err).message, variant: 'danger' }));
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<KeyRound className="h-5 w-5" aria-hidden="true" />}
        title="Developer Integrations"
        description="Issue tenant-scoped API keys for external e-commerce/ERP order ingestion with idempotency protection."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Create API Key</span>
          </Button>
        }
      />

      {createdSecret ? (
        <Alert variant="warning" title="Save your credentials now — shown once only">
          <div className="mt-2 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--bg-surface)] p-2.5">
              <code className="break-all font-mono font-semibold text-[var(--text-primary)]">
                {createdSecret.rawKey}
              </code>
              <Button
                size="sm"
                variant="outline"
                onClick={() => copy(createdSecret.rawKey, 'API key')}
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copy Key</span>
              </Button>
            </div>
            {createdSecret.webhookSecret ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--bg-surface)] p-2.5">
                <code className="break-all font-mono text-[var(--text-primary)]">
                  Webhook secret: {createdSecret.webhookSecret}
                </code>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => copy(createdSecret.webhookSecret!, 'Webhook secret')}
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy Secret</span>
                </Button>
              </div>
            ) : null}
            <Button size="sm" variant="ghost" onClick={() => setCreatedSecret(null)}>
              I&apos;ve saved these securely — dismiss
            </Button>
          </div>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle as="h2">Tenant API Keys</CardTitle>
          <CardDescription>
            Keys are hashed with SHA-256 at rest. Webhook signing secrets use AES-256-GCM.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-12 w-full rounded-xl" />
              <Skeleton className="h-12 w-full rounded-xl" />
            </div>
          ) : error ? (
            <Alert variant="danger">{normalizeApiError(error).message}</Alert>
          ) : !keys || keys.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--text-secondary)]">
              No API keys generated yet.
            </p>
          ) : (
            <div
              className="responsive-table-wrap"
              role="region"
              tabIndex={0}
              aria-label="API keys table"
            >
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Prefix</th>
                    <th>Scopes</th>
                    <th>Status</th>
                    <th>Last Used</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {keys.map((k) => (
                    <tr key={k.id}>
                      <td className="font-semibold">{k.name}</td>
                      <td data-label="Prefix" className="font-mono text-xs">
                        {k.keyPrefix}_••••
                      </td>
                      <td data-label="Scopes" className="text-xs">
                        {k.scopes.join(', ')}
                      </td>
                      <td data-label="Status">
                        <Badge variant={k.revokedAt ? 'danger' : 'success'}>
                          {k.revokedAt ? 'REVOKED' : 'ACTIVE'}
                        </Badge>
                      </td>
                      <td data-label="Last Used" className="text-xs text-[var(--text-muted)]">
                        {k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleString() : 'Never'}
                      </td>
                      <td data-label="Action" className="text-right">
                        {!k.revokedAt ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setRevokeTarget(k)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-[var(--status-danger)]" aria-hidden="true" />
                            <span>Revoke</span>
                          </Button>
                        ) : (
                          <span className="text-xs text-[var(--text-muted)]">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Code2 className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
              <CardTitle as="h2">External Merchant Intake Example</CardTitle>
            </div>
            <CardDescription>
              Protected by <code>x-api-key</code> and <code>idempotency-key</code> (24h replay cache).
            </CardDescription>
          </div>
          <Button size="sm" variant="outline" onClick={() => copy(sampleCurl, 'cURL example')}>
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Copy cURL</span>
          </Button>
        </CardHeader>
        <CardContent>
          <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-[#0b1222] p-4 font-mono text-xs leading-relaxed text-slate-200">
            <code>{sampleCurl}</code>
          </pre>
        </CardContent>
      </Card>

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Generate API Key"
        description="Creates a tenant-scoped key with deliveries:write and deliveries:read access."
      >
        <form className="space-y-4" onSubmit={handleCreate}>
          {createError ? (
            <Alert variant="danger">{normalizeApiError(createError).message}</Alert>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="ak-name" required>
              Key label
            </Label>
            <Input
              id="ak-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Shopify ERP Connector"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ak-webhook">Outbound webhook URL (optional)</Label>
            <Input
              id="ak-webhook"
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://merchant.example.com/webhooks/dispatchos"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={isCreating}>
              Generate Key
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        title="Revoke API Key"
        description={revokeTarget?.name}
        footer={
          <>
            <Button variant="outline" onClick={() => setRevokeTarget(null)}>
              Cancel
            </Button>
            <Button variant="danger" isLoading={isRevoking} onClick={() => void handleRevoke()}>
              Confirm Revoke
            </Button>
          </>
        }
      >
        <div className="flex items-start gap-2.5 text-sm text-[var(--text-secondary)]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-danger)]" aria-hidden="true" />
          <p>
            External systems using <code>{revokeTarget?.keyPrefix}_••••</code> will immediately
            receive <strong>401 Unauthorized</strong>.
          </p>
        </div>
      </Dialog>
    </div>
  );
}
