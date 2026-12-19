import { zodResolver } from '@hookform/resolvers/zod';
import {
  GLOBAL_ROLES,
  PERMISSIONS,
  hasPermissionInList,
  loginSchema,
  type LoginInput,
} from '@dispatchos/shared';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Alert } from '@/components/feedback/Alert';
import { Button } from '@/components/ui/Button';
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
import { useLoginMutation } from '@/services/api/authApi';
import { normalizeApiError } from '@/services/api/baseApi';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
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
      navigate('/profile', { replace: true });
    } catch {
      // Displayed via RTK Query error state
    }
  };

  return (
    <div className="mx-auto max-w-md py-6">
      <Card>
        <CardHeader>
          <CardTitle as="h1">Sign in to DispatchOS</CardTitle>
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
              <Input
                id="login-email"
                type="email"
                placeholder="dispatcher@company.com"
                autoComplete="email"
                hasError={Boolean(errors.email)}
                aria-describedby={errors.email ? 'login-email-err' : undefined}
                {...register('email')}
              />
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
                  className="text-xs font-medium text-[var(--accent-primary)] hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <Input
                id="login-password"
                type="password"
                placeholder="Enter password"
                autoComplete="current-password"
                hasError={Boolean(errors.password)}
                aria-describedby={errors.password ? 'login-password-err' : undefined}
                {...register('password')}
              />
              {errors.password ? (
                <p
                  id="login-password-err"
                  className="text-xs text-[var(--status-danger)]"
                >
                  {errors.password.message}
                </p>
              ) : null}
            </div>

            <Button type="submit" className="w-full" isLoading={isLoading}>
              Sign In
            </Button>
          </form>
        </CardContent>
        <CardFooter className="justify-between text-xs text-[var(--text-secondary)]">
          <span>Need an account?</span>
          <Link
            to="/register"
            className="font-medium text-[var(--accent-primary)] hover:underline"
          >
            Create workspace
          </Link>
        </CardFooter>
      </Card>
    </div>
  );
}
