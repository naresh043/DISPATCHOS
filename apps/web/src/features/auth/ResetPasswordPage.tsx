import { zodResolver } from '@hookform/resolvers/zod';
import { resetPasswordSchema, type ResetPasswordInput } from '@dispatchos/shared';
import { KeyRound, Lock } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert } from '@/shared/components/feedback/Alert';
import { Button, buttonVariants } from '@/shared/components/ui/Button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/Card';
import { Input } from '@/shared/components/ui/Input';
import { Label } from '@/shared/components/ui/Label';
import { AuthLayout } from '@/features/auth/AuthLayout';
import { useResetPasswordMutation } from '@/shared/api/authApi';
import { normalizeApiError } from '@/shared/api/baseApi';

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
    <AuthLayout>
      <Card className="shadow-[var(--shadow-md)]">
        <CardHeader className="space-y-1.5">
          <CardTitle as="h1" className="text-xl">
            Reset password
          </CardTitle>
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
              <Link to="/login" className={buttonVariants({ size: 'lg', className: 'w-full' })}>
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
                <div className="relative">
                  <KeyRound
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                  <Input
                    id="reset-token"
                    placeholder="Paste reset token"
                    className="pl-10 font-mono text-xs"
                    hasError={Boolean(errors.token)}
                    {...register('token')}
                  />
                </div>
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
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                  <Input
                    id="reset-password"
                    type="password"
                    placeholder="At least 8 characters"
                    className="pl-10"
                    hasError={Boolean(errors.newPassword)}
                    {...register('newPassword')}
                  />
                </div>
                {errors.newPassword ? (
                  <p className="text-xs text-[var(--status-danger)]">
                    {errors.newPassword.message}
                  </p>
                ) : null}
              </div>

              <Button type="submit" size="lg" className="w-full" isLoading={isLoading}>
                Reset Password
              </Button>
            </form>
          )}
        </CardContent>
        <CardFooter className="justify-between text-xs text-[var(--text-secondary)]">
          <span>Back to sign in</span>
          <Link to="/login" className="font-semibold text-[var(--accent-primary)] hover:underline">
            Sign In
          </Link>
        </CardFooter>
      </Card>
    </AuthLayout>
  );
}
