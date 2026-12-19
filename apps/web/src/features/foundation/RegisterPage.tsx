import { zodResolver } from '@hookform/resolvers/zod';
import { registerSchema, type RegisterInput } from '@dispatchos/shared';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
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
import { useRegisterMutation } from '@/services/api/authApi';
import { normalizeApiError } from '@/services/api/baseApi';

export function RegisterPage() {
  const navigate = useNavigate();
  const [registerUser, { isLoading, error }] = useRegisterMutation();
  const normalizedError = error ? normalizeApiError(error) : null;

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      password: '',
      accountType: 'BUSINESS_OWNER',
      organizationName: '',
      organizationSlug: '',
    },
  });

  const accountType = watch('accountType');

  const onSubmit = async (values: RegisterInput) => {
    try {
      const payload: RegisterInput = {
        firstName: values.firstName,
        lastName: values.lastName || undefined,
        email: values.email,
        phone: values.phone,
        password: values.password,
        accountType: values.accountType,
        ...(values.accountType === 'BUSINESS_OWNER'
          ? {
              organizationName: values.organizationName || undefined,
              organizationSlug: values.organizationSlug || undefined,
            }
          : {}),
      };
      const result = await registerUser(payload).unwrap();
      navigate(result.session.activeOrganizationId ? '/app' : '/profile', {
        replace: true,
      });
    } catch {
      // Displayed via RTK Query error state
    }
  };

  return (
    <div className="mx-auto max-w-lg py-6">
      <Card>
        <CardHeader>
          <CardTitle as="h1">Create a DispatchOS Account</CardTitle>
          <CardDescription>
            Register as a Business Owner, Delivery Partner, or Customer.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {normalizedError ? (
            <Alert variant="danger" title="Registration failed">
              {normalizedError.message}
            </Alert>
          ) : null}

          <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="reg-account-type" required>
                Account type
              </Label>
              <select
                id="reg-account-type"
                className="flex h-10 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
                {...register('accountType')}
              >
                <option value="BUSINESS_OWNER">Business Owner (Create Organization)</option>
                <option value="CUSTOMER">Customer</option>
                <option value="DELIVERY_PARTNER">Delivery Partner</option>
              </select>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="reg-first-name" required>
                  First name
                </Label>
                <Input
                  id="reg-first-name"
                  placeholder="Ada"
                  hasError={Boolean(errors.firstName)}
                  {...register('firstName')}
                />
                {errors.firstName ? (
                  <p className="text-xs text-[var(--status-danger)]">
                    {errors.firstName.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="reg-last-name">Last name</Label>
                <Input id="reg-last-name" placeholder="Lovelace" {...register('lastName')} />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="reg-email" required>
                  Email
                </Label>
                <Input
                  id="reg-email"
                  type="email"
                  placeholder="ops@company.com"
                  hasError={Boolean(errors.email)}
                  {...register('email')}
                />
                {errors.email ? (
                  <p className="text-xs text-[var(--status-danger)]">
                    {errors.email.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="reg-phone" required>
                  Phone number
                </Label>
                <Input
                  id="reg-phone"
                  placeholder="+91 9876543210"
                  hasError={Boolean(errors.phone)}
                  {...register('phone')}
                />
                {errors.phone ? (
                  <p className="text-xs text-[var(--status-danger)]">
                    {errors.phone.message}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="reg-password" required>
                Password
              </Label>
              <Input
                id="reg-password"
                type="password"
                placeholder="At least 8 characters"
                hasError={Boolean(errors.password)}
                {...register('password')}
              />
              {errors.password ? (
                <p className="text-xs text-[var(--status-danger)]">
                  {errors.password.message}
                </p>
              ) : null}
            </div>

            {accountType === 'BUSINESS_OWNER' ? (
              <div className="grid grid-cols-1 gap-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 p-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="reg-org-name" required>
                    Organization name
                  </Label>
                  <Input
                    id="reg-org-name"
                    placeholder="Metro Express"
                    hasError={Boolean(errors.organizationName)}
                    {...register('organizationName')}
                  />
                  {errors.organizationName ? (
                    <p className="text-xs text-[var(--status-danger)]">
                      {errors.organizationName.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="reg-org-slug">Workspace slug (optional)</Label>
                  <Input
                    id="reg-org-slug"
                    placeholder="metro-express"
                    hasError={Boolean(errors.organizationSlug)}
                    {...register('organizationSlug')}
                  />
                  {errors.organizationSlug ? (
                    <p className="text-xs text-[var(--status-danger)]">
                      {errors.organizationSlug.message}
                    </p>
                  ) : null}
                </div>
              </div>
            ) : null}

            <Button type="submit" className="w-full" isLoading={isLoading}>
              Create Account
            </Button>
          </form>
        </CardContent>
        <CardFooter className="justify-between text-xs text-[var(--text-secondary)]">
          <span>Already registered?</span>
          <Link
            to="/login"
            className="font-medium text-[var(--accent-primary)] hover:underline"
          >
            Sign in
          </Link>
        </CardFooter>
      </Card>
    </div>
  );
}
