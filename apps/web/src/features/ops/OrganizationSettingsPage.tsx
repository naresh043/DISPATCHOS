import { zodResolver } from '@hookform/resolvers/zod';
import {
  PERMISSIONS,
  hasPermissionInList,
  updateOrganizationSchema,
  type UpdateOrganizationInput,
} from '@dispatchos/shared';
import { Settings } from 'lucide-react';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Alert } from '@/shared/components/feedback/Alert';
import { Skeleton } from '@/shared/components/feedback/Skeleton';
import { PageHeader } from '@/shared/components/layout/PageHeader';
import { Button } from '@/shared/components/ui/Button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/Card';
import { Input } from '@/shared/components/ui/Input';
import { Label } from '@/shared/components/ui/Label';
import { pushToast } from '@/shared/notifications/toastSlice';
import { normalizeApiError } from '@/shared/api/baseApi';
import {
  useGetCurrentOrganizationQuery,
  useUpdateCurrentOrganizationMutation,
} from '@/shared/api/organizationApi';

export function OrganizationSettingsPage() {
  const dispatch = useAppDispatch();
  const permissions = useAppSelector((state) => state.auth.session?.permissions ?? []);
  const canWrite = hasPermissionInList(permissions, PERMISSIONS.ORG_WRITE);

  const { data: org, isLoading, error } = useGetCurrentOrganizationQuery();
  const [updateOrg, { isLoading: isSaving, error: saveError }] =
    useUpdateCurrentOrganizationMutation();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<UpdateOrganizationInput>({
    resolver: zodResolver(updateOrganizationSchema),
  });

  useEffect(() => {
    if (!org) return;
    reset({
      name: org.name,
      organizationType: org.organizationType,
      contactEmail: org.contactEmail ?? '',
      phoneNumber: org.phoneNumber ?? '',
      address: org.address ?? '',
      settings: {
        currency: org.settings.currency,
        timezone: org.settings.timezone,
        operatingHours: org.settings.operatingHours,
        requirePhotoPod: org.settings.requirePhotoPod,
        requireOtpPod: org.settings.requireOtpPod,
      },
    });
  }, [org, reset]);

  const onSubmit = async (values: UpdateOrganizationInput) => {
    try {
      await updateOrg({
        ...values,
        contactEmail: values.contactEmail || null,
        phoneNumber: values.phoneNumber || null,
        address: values.address || null,
      }).unwrap();
      dispatch(
        pushToast({ title: 'Organization settings saved', variant: 'success' })
      );
    } catch {
      // Displayed via saveError
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error || !org) {
    return (
      <Alert variant="danger" title="Could not load organization">
        {error ? normalizeApiError(error).message : 'Organization not found.'}
      </Alert>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        icon={<Settings className="h-5 w-5" aria-hidden="true" />}
        title="Organization Settings"
        description={`Slug: ${org.slug} · Status: ${org.status}`}
      />

      <Card>
        <CardHeader>
          <CardTitle as="h2">Profile &amp; Operations</CardTitle>
          <CardDescription>
            {canWrite
              ? 'Update your organization details and delivery verification policy.'
              : 'Read-only view (org.write permission required to edit).'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {saveError ? (
            <Alert variant="danger" title="Update failed">
              {normalizeApiError(saveError).message}
            </Alert>
          ) : null}

          <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="org-name" required>
                  Organization name
                </Label>
                <Input
                  id="org-name"
                  disabled={!canWrite}
                  hasError={Boolean(errors.name)}
                  {...register('name')}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="org-type">Type</Label>
                <select
                  id="org-type"
                  disabled={!canWrite}
                  className="flex h-10 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm disabled:opacity-50"
                  {...register('organizationType')}
                >
                  <option value="LOGISTICS">Logistics</option>
                  <option value="COMMERCE">Commerce</option>
                  <option value="PHARMACY">Pharmacy</option>
                  <option value="FOOD_DELIVERY">Food Delivery</option>
                  <option value="COURIER">Courier</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="org-email">Contact email</Label>
                <Input
                  id="org-email"
                  type="email"
                  disabled={!canWrite}
                  {...register('contactEmail')}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="org-phone">Phone number</Label>
                <Input id="org-phone" disabled={!canWrite} {...register('phoneNumber')} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="org-address">Address</Label>
              <Input id="org-address" disabled={!canWrite} {...register('address')} />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="org-currency">Currency (3-letter code)</Label>
                <Input
                  id="org-currency"
                  disabled={!canWrite}
                  {...register('settings.currency')}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="org-timezone">Timezone</Label>
                <Input
                  id="org-timezone"
                  disabled={!canWrite}
                  {...register('settings.timezone')}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-6 pt-2 text-sm">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  disabled={!canWrite}
                  {...register('settings.requireOtpPod')}
                />
                <span>Require OTP for Proof of Delivery</span>
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  disabled={!canWrite}
                  {...register('settings.requirePhotoPod')}
                />
                <span>Require Photo for Proof of Delivery</span>
              </label>
            </div>

            {canWrite ? (
              <div className="flex justify-end pt-2">
                <Button type="submit" isLoading={isSaving}>
                  Save Changes
                </Button>
              </div>
            ) : null}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
