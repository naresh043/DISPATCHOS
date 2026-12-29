import { zodResolver } from '@hookform/resolvers/zod';
import { forgotPasswordSchema, type ForgotPasswordInput } from '@dispatchos/shared';
import { Mail } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { Alert } from '@/shared/components/feedback/Alert';
import { Button } from '@/shared/components/ui/Button';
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
import { useForgotPasswordMutation } from '@/shared/api/authApi';
import { normalizeApiError } from '@/shared/api/baseApi';

export function ForgotPasswordPage() {
  const [forgotPassword, { isLoading, isSuccess, error }] =
    useForgotPasswordMutation();
  const normalizedError = error ? normalizeApiError(error) : null;

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = async (values: ForgotPasswordInput) => {
    try {
      await forgotPassword(values).unwrap();
    } catch {
      // Displayed via RTK Query error state
    }
  };

  return (
    <AuthLayout>
      <Card className="shadow-[var(--shadow-md)]">
        <CardHeader className="space-y-1.5">
          <CardTitle as="h1" className="text-xl">
            Forgot password
          </CardTitle>
          <CardDescription>
            Enter your email address and we will send a password reset link if an account exists.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isSuccess ? (
            <Alert variant="success" title="Check your inbox">
              If an account exists for that email, a password reset link has been sent.
            </Alert>
          ) : null}
          {normalizedError ? (
            <Alert variant="danger" title="Request failed">
              {normalizedError.message}
            </Alert>
          ) : null}
          <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="forgot-email" required>
                Email address
              </Label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <Input
                  id="forgot-email"
                  type="email"
                  placeholder="you@company.com"
                  className="pl-10"
                  hasError={Boolean(errors.email)}
                  {...register('email')}
                />
              </div>
              {errors.email ? (
                <p className="text-xs text-[var(--status-danger)]">
                  {errors.email.message}
                </p>
              ) : null}
            </div>
            <Button type="submit" size="lg" className="w-full" isLoading={isLoading}>
              Send reset link
            </Button>
          </form>
        </CardContent>
        <CardFooter className="justify-between text-xs text-[var(--text-secondary)]">
          <span>Remembered your password?</span>
          <Link to="/login" className="font-semibold text-[var(--accent-primary)] hover:underline">
            Back to Sign In
          </Link>
        </CardFooter>
      </Card>
    </AuthLayout>
  );
}
