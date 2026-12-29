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
import { Users, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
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
import { useGetHubsQuery } from '@/shared/api/fleetApi';
import {
  useGetMembersQuery,
  useInviteMemberMutation,
  useRevokeMemberMutation,
  useUpdateMemberRoleMutation,
} from '@/shared/api/organizationApi';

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
  const [revokeTarget, setRevokeTarget] = useState<MembershipDto | null>(null);
  const [selectedRole, setSelectedRole] = useState<InvitableRole>('DISPATCHER');
  const [selectedHubIds, setSelectedHubIds] = useState<string[]>([]);

  const { data, isLoading, error } = useGetMembersQuery({ page: 1, limit: 50 });
  const { data: hubsData } = useGetHubsQuery({ page: 1, limit: 100 });
  const [inviteMember, { isLoading: isInviting, error: inviteError }] =
    useInviteMemberMutation();
  const [updateMemberRole, { isLoading: isUpdatingRole, error: roleError }] =
    useUpdateMemberRoleMutation();
  const [revokeMember, { isLoading: isRevoking, error: revokeError }] =
    useRevokeMemberMutation();

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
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
  const watchedInviteHubIds = watch('hubIds');

  const toggleInviteHub = (hubId: string) => {
    const next = watchedInviteHubIds.includes(hubId)
      ? watchedInviteHubIds.filter((id) => id !== hubId)
      : [...watchedInviteHubIds, hubId];
    setValue('hubIds', next, { shouldValidate: true });
  };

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
    setSelectedHubIds([...member.hubIds]);
  };

  const handleSaveRole = async () => {
    if (!roleTarget) return;
    try {
      await updateMemberRole({
        id: roleTarget.id,
        body: { role: selectedRole, hubIds: selectedHubIds },
      }).unwrap();
      dispatch(pushToast({ title: 'Member role updated', variant: 'success' }));
      setRoleTarget(null);
    } catch {
      // Displayed via roleError
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;
    try {
      await revokeMember(revokeTarget.id).unwrap();
      dispatch(pushToast({ title: 'Member access revoked', variant: 'success' }));
      setRevokeTarget(null);
    } catch {
      // Displayed via revokeError
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<Users className="h-5 w-5" aria-hidden="true" />}
        title="Team Members"
        description="Manage invitations, hub assignments, and role-based access within your organization."
        actions={
          canWrite && assignableRoles.length > 0 ? (
            <Button onClick={() => setInviteOpen(true)}>
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              <span>Invite Member</span>
            </Button>
          ) : null
        }
      />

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
            <div
              className="responsive-table-wrap"
              role="region"
              tabIndex={0}
              aria-label="Team members table"
            >
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((member) => {
                    const canEditTarget =
                      canWrite &&
                      actorRole !== null &&
                      member.userId !== session?.user.id &&
                      member.role !== TENANT_ROLES.BUSINESS_OWNER &&
                      canActorAssignTenantRole(actorRole, member.role);

                    return (
                      <tr key={member.id}>
                        <td>
                          <div>
                            <p className="font-semibold text-[var(--text-primary)]">
                              {member.user?.name ?? member.inviteEmail ?? 'Pending user'}
                            </p>
                            <p className="text-xs text-[var(--text-muted)]">
                              {member.user?.email ?? member.inviteEmail}
                            </p>
                          </div>
                        </td>
                        <td data-label="Role">
                          <Badge variant="neutral">{member.role}</Badge>
                        </td>
                        <td data-label="Status">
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
                        <td data-label="Actions" className="text-right">
                          {canEditTarget && member.status !== 'REVOKED' ? (
                            <div className="flex flex-wrap justify-end gap-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => openRoleDialog(member)}
                              >
                                Change role
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setRevokeTarget(member)}
                              >
                                Revoke
                              </Button>
                            </div>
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
            <div className="space-y-1.5">
              <Label required>Assign Hub(s)</Label>
              {!hubsData?.items.length ? (
                <Alert variant="warning">
                  Create a hub under Hubs before inviting a Hub Manager.
                </Alert>
              ) : (
                <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-lg border border-[var(--border-subtle)] p-2.5">
                  {hubsData.items.map((hub) => (
                    <label
                      key={hub.id}
                      className="flex cursor-pointer items-center gap-2 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={watchedInviteHubIds.includes(hub.id)}
                        onChange={() => toggleInviteHub(hub.id)}
                        className="h-4 w-4 rounded"
                      />
                      <span>
                        {hub.name}{' '}
                        <span className="font-mono text-xs text-[var(--text-muted)]">
                          ({hub.code})
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>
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
              <Label required>Assigned Hub(s)</Label>
              {!hubsData?.items.length ? (
                <Alert variant="warning">No hubs available in this organization.</Alert>
              ) : (
                <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-lg border border-[var(--border-subtle)] p-2.5">
                  {hubsData.items.map((hub) => (
                    <label
                      key={hub.id}
                      className="flex cursor-pointer items-center gap-2 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={selectedHubIds.includes(hub.id)}
                        onChange={() =>
                          setSelectedHubIds((prev) =>
                            prev.includes(hub.id)
                              ? prev.filter((id) => id !== hub.id)
                              : [...prev, hub.id]
                          )
                        }
                        className="h-4 w-4 rounded"
                      />
                      <span>
                        {hub.name}{' '}
                        <span className="font-mono text-xs text-[var(--text-muted)]">
                          ({hub.code})
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </div>
      </Dialog>

      <Dialog
        open={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        title="Revoke Member Access"
        description={revokeTarget?.user?.email ?? revokeTarget?.inviteEmail ?? ''}
        footer={
          <>
            <Button variant="outline" onClick={() => setRevokeTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              isLoading={isRevoking}
              onClick={handleConfirmRevoke}
            >
              Revoke Access
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {revokeError ? (
            <Alert variant="danger">{normalizeApiError(revokeError).message}</Alert>
          ) : null}
          <p className="text-sm text-[var(--text-secondary)]">
            Revoking immediately removes this member&apos;s access to your organization.
            If they are a driver, they will also be forced OFFLINE.
          </p>
        </div>
      </Dialog>
    </div>
  );
}
