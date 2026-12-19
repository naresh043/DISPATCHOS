import { zodResolver } from '@hookform/resolvers/zod';
import {
  ASSIGNABLE_ROLES_BY_ACTOR,
  PERMISSIONS,
  TENANT_ROLES,
  canActorAssignTenantRole,
  hasPermissionInList,
  inviteMemberSchema,
  type InviteMemberInput,
  type MembershipDto,
  type TenantRole,
} from '@dispatchos/shared';
import { UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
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
import { Label } from '@/components/ui/Label';
import { pushToast } from '@/features/notifications/toastSlice';
import { normalizeApiError } from '@/services/api/baseApi';
import {
  useGetMembersQuery,
  useInviteMemberMutation,
  useUpdateMemberRoleMutation,
} from '@/services/api/organizationApi';

type InvitableRole =
  | 'BUSINESS_ADMIN'
  | 'HUB_MANAGER'
  | 'DISPATCHER'
  | 'DELIVERY_PARTNER';

export function TeamMembersPage() {
  const dispatch = useAppDispatch();
  const session = useAppSelector((state) => state.auth.session);
  const actorRole = session?.tenantRole ?? null;
  const canWrite = session
    ? hasPermissionInList(session.permissions, PERMISSIONS.MEMBERS_WRITE)
    : false;
  const assignableRoles: readonly TenantRole[] = actorRole
    ? ASSIGNABLE_ROLES_BY_ACTOR[actorRole] ?? []
    : [];

  const [inviteOpen, setInviteOpen] = useState(false);
  const [roleTarget, setRoleTarget] = useState<MembershipDto | null>(null);
  const [selectedRole, setSelectedRole] = useState<InvitableRole>('DISPATCHER');
  const [hubIdText, setHubIdText] = useState('');

  const { data, isLoading, error } = useGetMembersQuery({ page: 1, limit: 50 });
  const [inviteMember, { isLoading: isInviting, error: inviteError }] =
    useInviteMemberMutation();
  const [updateMemberRole, { isLoading: isUpdatingRole, error: roleError }] =
    useUpdateMemberRoleMutation();

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<InviteMemberInput>({
    resolver: zodResolver(inviteMemberSchema),
    defaultValues: {
      name: '',
      email: '',
      role: 'DISPATCHER',
      hubIds: [],
    },
  });

  const watchedInviteRole = watch('role');

  const onInviteSubmit = async (values: InviteMemberInput) => {
    try {
      await inviteMember(values).unwrap();
      dispatch(
        pushToast({ title: 'Invitation sent', variant: 'success' })
      );
      reset();
      setInviteOpen(false);
    } catch {
      // Displayed via inviteError
    }
  };

  const openRoleDialog = (member: MembershipDto) => {
    setRoleTarget(member);
    setSelectedRole(
      (assignableRoles.includes(member.role)
        ? member.role
        : assignableRoles[0] ?? 'DISPATCHER') as InvitableRole
    );
    setHubIdText(member.hubIds.join(', '));
  };

  const handleSaveRole = async () => {
    if (!roleTarget) return;
    const hubIds = hubIdText
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
    try {
      await updateMemberRole({
        id: roleTarget.id,
        body: { role: selectedRole, hubIds },
      }).unwrap();
      dispatch(pushToast({ title: 'Member role updated', variant: 'success' }));
      setRoleTarget(null);
    } catch {
      // Displayed via roleError
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Team Members</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Manage invitations and role-based access within your active organization.
          </p>
        </div>
        {canWrite && assignableRoles.length > 0 ? (
          <Button onClick={() => setInviteOpen(true)}>
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            <span>Invite Member</span>
          </Button>
        ) : null}
      </div>

      <Card>
        <CardHeader>
          <CardTitle as="h2">Members &amp; Pending Invitations</CardTitle>
          <CardDescription>
            {data ? `${data.total} total record(s)` : 'Organization roster'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : error ? (
            <Alert variant="danger">{normalizeApiError(error).message}</Alert>
          ) : !data || data.items.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No members found.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--border-subtle)] text-xs uppercase text-[var(--text-muted)]">
                  <tr>
                    <th className="py-2 pr-4">Member</th>
                    <th className="py-2 pr-4">Role</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {data.items.map((member) => {
                    const canEditTarget =
                      canWrite &&
                      actorRole !== null &&
                      member.userId !== session?.user.id &&
                      member.role !== TENANT_ROLES.BUSINESS_OWNER &&
                      canActorAssignTenantRole(actorRole, member.role);

                    return (
                      <tr key={member.id}>
                        <td className="py-3 pr-4">
                          <p className="font-medium">
                            {member.user?.name ?? member.inviteEmail ?? 'Pending user'}
                          </p>
                          <p className="text-xs text-[var(--text-muted)]">
                            {member.user?.email ?? member.inviteEmail}
                          </p>
                        </td>
                        <td className="py-3 pr-4">
                          <Badge variant="neutral">{member.role}</Badge>
                        </td>
                        <td className="py-3 pr-4">
                          <Badge
                            variant={
                              member.status === 'ACTIVE'
                                ? 'success'
                                : member.status === 'INVITED'
                                  ? 'info'
                                  : 'warning'
                            }
                          >
                            {member.status}
                          </Badge>
                        </td>
                        <td className="py-3 text-right">
                          {canEditTarget ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openRoleDialog(member)}
                            >
                              Change role
                            </Button>
                          ) : (
                            <span className="text-xs text-[var(--text-muted)]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite Team Member"
        description="Send a secure single-use invitation link. Membership activates after email verification."
      >
        <form className="space-y-4" onSubmit={handleSubmit(onInviteSubmit)} noValidate>
          {inviteError ? (
            <Alert variant="danger">{normalizeApiError(inviteError).message}</Alert>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="inv-name" required>
              Full name
            </Label>
            <Input
              id="inv-name"
              hasError={Boolean(errors.name)}
              {...register('name')}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="inv-email" required>
              Email address
            </Label>
            <Input
              id="inv-email"
              type="email"
              hasError={Boolean(errors.email)}
              {...register('email')}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="inv-role" required>
              Role
            </Label>
            <select
              id="inv-role"
              className="flex h-10 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
              {...register('role')}
            >
              {assignableRoles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          {watchedInviteRole === TENANT_ROLES.HUB_MANAGER ? (
            <Alert variant="info">
              Hub Managers require at least one valid hubId (hub creation arrives in Phase 3).
            </Alert>
          ) : null}

          {errors.hubIds ? (
            <p className="text-xs text-[var(--status-danger)]">{errors.hubIds.message}</p>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setInviteOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={isInviting}>
              Send Invitation
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(roleTarget)}
        onClose={() => setRoleTarget(null)}
        title="Change Member Role"
        description={roleTarget?.user?.email ?? roleTarget?.inviteEmail ?? ''}
        footer={
          <>
            <Button variant="outline" onClick={() => setRoleTarget(null)}>
              Cancel
            </Button>
            <Button onClick={handleSaveRole} isLoading={isUpdatingRole}>
              Save Role
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {roleError ? (
            <Alert variant="danger">{normalizeApiError(roleError).message}</Alert>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="edit-role">New role</Label>
            <select
              id="edit-role"
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value as InvitableRole)}
              className="flex h-10 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
            >
              {assignableRoles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          {selectedRole === TENANT_ROLES.HUB_MANAGER ? (
            <div className="space-y-1.5">
              <Label htmlFor="edit-hub-ids" required>
                Hub IDs (comma-separated)
              </Label>
              <Input
                id="edit-hub-ids"
                value={hubIdText}
                onChange={(e) => setHubIdText(e.target.value)}
                placeholder="507f1f77bcf86cd799439011"
              />
            </div>
          ) : null}
        </div>
      </Dialog>
    </div>
  );
}
