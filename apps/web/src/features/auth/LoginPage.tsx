import { zodResolver } from '@hookform/resolvers/zod';
import {
  GLOBAL_ROLES,
  PERMISSIONS,
  hasPermissionInList,
  loginSchema,
  type LoginInput,
} from '@dispatchos/shared';
import { Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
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
import { useLoginMutation } from '@/shared/api/authApi';
import { normalizeApiError } from '@/shared/api/baseApi';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [showPassword, setShowPassword] = useState(false);
  const [login, { isLoading, error }] = useLoginMutation();
  const normalizedError = error ? normalizeApiError(error) : null;

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (values: LoginInput) => {
    try {
      const result = await login(values).unwrap();
      const from = (location.state as { from?: string } | null)?.from;
      if (from && from.startsWith('/')) {
        navigate(from, { replace: true });
        return;
      }
      if (result.session.user.globalRole === GLOBAL_ROLES.SUPER_ADMIN) {
        navigate('/admin/organizations', { replace: true });
        return;
      }
      if (hasPermissionInList(result.session.permissions, PERMISSIONS.ORG_READ)) {
        navigate('/app', { replace: true });
        return;
      }
      if (hasPermissionInList(result.session.permissions, PERMISSIONS.DRIVERS_SELF_MANAGE)) {
        navigate('/driver', { replace: true });
        return;
      }
      if (result.session.tenantRole === 'CUSTOMER' || !result.session.activeOrganizationId) {
        navigate('/customer/orders', { replace: true });
        return;
      }
      navigate('/profile', { replace: true });
    } catch {
      // Displayed via RTK Query error state
    }
  };

  return (
    <AuthLayout>
      <Card className="shadow-[var(--shadow-md)]">
        <CardHeader className="space-y-1.5">
          <CardTitle as="h1" className="text-xl">
            Sign in to DispatchOS
          </CardTitle>
          <CardDescription>
            Access your workspace using your email and password.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {normalizedError ? (
            <Alert variant="danger" title="Sign in failed">
              {normalizedError.message}
            </Alert>
          ) : null}

          <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="login-email" required>
                Email address
              </Label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <Input
                  id="login-email"
                  type="email"
                  placeholder="owner@metrorush.local"
                  autoComplete="email"
                  className="pl-10"
                  hasError={Boolean(errors.email)}
                  aria-describedby={errors.email ? 'login-email-err' : undefined}
                  {...register('email')}
                />
              </div>
              {errors.email ? (
                <p id="login-email-err" className="text-xs text-[var(--status-danger)]">
                  {errors.email.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="login-password" required>
                  Password
                </Label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-semibold text-[var(--accent-primary)] hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <Input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter password"
                  autoComplete="current-password"
                  className="pr-10 pl-10"
                  hasError={Boolean(errors.password)}
                  aria-describedby={errors.password ? 'login-password-err' : undefined}
                  {...register('password')}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded-md p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {errors.password ? (
                <p
                  id="login-password-err"
                  className="text-xs text-[var(--status-danger)]"
                >
                  {errors.password.message}
                </p>
              ) : null}
            </div>

            <Button type="submit" size="lg" className="w-full" isLoading={isLoading}>
              Sign In
            </Button>
          </form>
        </CardContent>
        <CardFooter className="justify-between text-xs text-[var(--text-secondary)]">
          <span>Need an account?</span>
          <Link
            to="/register"
            className="font-semibold text-[var(--accent-primary)] hover:underline"
          >
            Create workspace
          </Link>
        </CardFooter>
      </Card>
    </AuthLayout>
  );
}
