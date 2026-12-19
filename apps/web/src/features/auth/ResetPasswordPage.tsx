import { zodResolver } from '@hookform/resolvers/zod';
import { resetPasswordSchema, type ResetPasswordInput } from '@dispatchos/shared';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert } from '@/components/feedback/Alert';
import { Button, buttonVariants } from '@/components/ui/Button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { useResetPasswordMutation } from '@/services/api/authApi';
import { normalizeApiError } from '@/services/api/baseApi';

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const initialToken = searchParams.get('token') ?? '';
  const [resetPassword, { isLoading, isSuccess, error }] =
    useResetPasswordMutation();
  const normalizedError = error ? normalizeApiError(error) : null;

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { token: initialToken, newPassword: '' },
  });

  const onSubmit = async (values: ResetPasswordInput) => {
    try {
      await resetPassword(values).unwrap();
    } catch {
      // Displayed via error alert
    }
  };

  return (
    <div className="mx-auto max-w-md py-6">
      <Card>
        <CardHeader>
          <CardTitle as="h1">Reset password</CardTitle>
          <CardDescription>
            Choose a new password. Existing sessions will be signed out.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isSuccess ? (
            <div className="space-y-4">
              <Alert variant="success" title="Password updated">
                Your password has been reset and all prior sessions were revoked.
              </Alert>
              <Link to="/login" className={buttonVariants({ className: 'w-full' })}>
                Sign in with new password
              </Link>
            </div>
          ) : (
            <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
              {normalizedError ? (
                <Alert variant="danger" title="Reset failed">
                  {normalizedError.message}
                </Alert>
              ) : null}

              <div className="space-y-1.5">
                <Label htmlFor="reset-token" required>
                  Reset token
                </Label>
                <Input
                  id="reset-token"
                  placeholder="Paste reset token"
                  hasError={Boolean(errors.token)}
                  {...register('token')}
                />
                {errors.token ? (
                  <p className="text-xs text-[var(--status-danger)]">
                    {errors.token.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="reset-password" required>
                  New password
                </Label>
                <Input
                  id="reset-password"
                  type="password"
                  placeholder="At least 8 characters"
                  hasError={Boolean(errors.newPassword)}
                  {...register('newPassword')}
                />
                {errors.newPassword ? (
                  <p className="text-xs text-[var(--status-danger)]">
                    {errors.newPassword.message}
                  </p>
                ) : null}
              </div>

              <Button type="submit" className="w-full" isLoading={isLoading}>
                Reset Password
              </Button>
            </form>
          )}
        </CardContent>
        <CardFooter className="justify-between text-xs text-[var(--text-secondary)]">
          <span>Back to sign in</span>
          <Link to="/login" className="font-medium text-[var(--accent-primary)] hover:underline">
            Sign In
          </Link>
        </CardFooter>
      </Card>
    </div>
  );
}
