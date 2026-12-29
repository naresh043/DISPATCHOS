import { zodResolver } from '@hookform/resolvers/zod';
import {
  acceptInvitationSchema,
  type AcceptInvitationInput,
} from '@dispatchos/shared';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert } from '@/shared/components/feedback/Alert';
import { Button, buttonVariants } from '@/shared/components/ui/Button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/Card';
import { Input } from '@/shared/components/ui/Input';
import { Label } from '@/shared/components/ui/Label';
import { normalizeApiError } from '@/shared/api/baseApi';
import { useAcceptInvitationMutation } from '@/shared/api/organizationApi';

export function AcceptInvitationPage() {
  const [searchParams] = useSearchParams();
  const initialToken = searchParams.get('token') ?? '';
  const [acceptInvite, { isLoading, isSuccess, data, error }] =
    useAcceptInvitationMutation();
  const normalizedError = error ? normalizeApiError(error) : null;

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<AcceptInvitationInput>({
    resolver: zodResolver(acceptInvitationSchema),
    defaultValues: { token: initialToken },
  });

  const onSubmit = async (values: AcceptInvitationInput) => {
    try {
      await acceptInvite(values).unwrap();
    } catch {
      // Displayed via error state
    }
  };

  return (
    <div className="mx-auto max-w-md py-6">
      <Card>
        <CardHeader>
          <CardTitle as="h1">Accept Team Invitation</CardTitle>
          <CardDescription>
            Verify your email matches the invited address to activate membership.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isSuccess && data ? (
            <div className="space-y-4">
              <Alert variant="success" title="Invitation accepted">
                You joined as {data.role}. Switch organizations from your profile to start.
              </Alert>
              <Link to="/profile" className={buttonVariants({ className: 'w-full' })}>
                Open Profile
              </Link>
            </div>
          ) : (
            <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
              {normalizedError ? (
                <Alert variant="danger" title="Could not accept invitation">
                  {normalizedError.message}
                </Alert>
              ) : null}
              <div className="space-y-1.5">
                <Label htmlFor="invite-token" required>
                  Invitation token
                </Label>
                <Input
                  id="invite-token"
                  placeholder="Paste invitation token"
                  hasError={Boolean(errors.token)}
                  {...register('token')}
                />
                {errors.token ? (
                  <p className="text-xs text-[var(--status-danger)]">
                    {errors.token.message}
                  </p>
                ) : null}
              </div>
              <Button type="submit" className="w-full" isLoading={isLoading}>
                Accept Invitation
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
