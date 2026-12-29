import { zodResolver } from '@hookform/resolvers/zod';
import { registerSchema, type RegisterInput } from '@dispatchos/shared';
import { Building2, Eye, EyeOff, Lock, Mail, Phone, User } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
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
import { useRegisterMutation } from '@/shared/api/authApi';
import { normalizeApiError } from '@/shared/api/baseApi';

export function RegisterPage() {
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [registerUser, { isLoading, error }] = useRegisterMutation();
  const normalizedError = error ? normalizeApiError(error) : null;

  const {
    register,
    handleSubmit,
    watch,
    unregister,
    formState: { errors },
  } = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      firstName: '',
      lastName: undefined,
      email: '',
      phone: '',
      password: '',
      accountType: 'BUSINESS_OWNER',
      organizationName: undefined,
      organizationSlug: undefined,
    },
  });

  const accountType = watch('accountType');

  useEffect(() => {
    if (accountType !== 'BUSINESS_OWNER') {
      unregister(['organizationName', 'organizationSlug']);
    }
  }, [accountType, unregister]);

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
      navigate(
        result.session.activeOrganizationId
          ? '/app'
          : values.accountType === 'CUSTOMER'
            ? '/customer/book'
            : '/profile',
        { replace: true }
      );
    } catch {
      // Displayed via RTK Query error state
    }
  };

  return (
    <AuthLayout maxWidthClass="max-w-xl">
      <Card className="shadow-[var(--shadow-md)]">
        <CardHeader className="space-y-1.5">
          <CardTitle as="h1" className="text-xl">
            Create a DispatchOS Account
          </CardTitle>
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
                className="flex h-10 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-sm text-[var(--text-primary)] shadow-[var(--shadow-xs)] transition-colors hover:border-[var(--accent-primary)]/50 focus:border-[var(--accent-primary)]"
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
                <div className="relative">
                  <User
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                  <Input
                    id="reg-first-name"
                    placeholder="Ada"
                    className="pl-10"
                    hasError={Boolean(errors.firstName)}
                    {...register('firstName')}
                  />
                </div>
                {errors.firstName ? (
                  <p className="text-xs text-[var(--status-danger)]">
                    {errors.firstName.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="reg-last-name">Last name</Label>
                <Input
                  id="reg-last-name"
                  placeholder="Lovelace"
                  {...register('lastName', {
                    setValueAs: (v: string) =>
                      typeof v === 'string' && v.trim() === '' ? undefined : v,
                  })}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="reg-email" required>
                  Email
                </Label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                  <Input
                    id="reg-email"
                    type="email"
                    placeholder="ops@company.com"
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

              <div className="space-y-1.5">
                <Label htmlFor="reg-phone" required>
                  Phone number
                </Label>
                <div className="relative">
                  <Phone
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                  <Input
                    id="reg-phone"
                    placeholder="+91 9876543210"
                    className="pl-10"
                    hasError={Boolean(errors.phone)}
                    {...register('phone')}
                  />
                </div>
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
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <Input
                  id="reg-password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="At least 8 characters"
                  className="pr-10 pl-10"
                  hasError={Boolean(errors.password)}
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
                <p className="text-xs text-[var(--status-danger)]">
                  {errors.password.message}
                </p>
              ) : null}
            </div>

            {accountType === 'BUSINESS_OWNER' ? (
              <div className="grid grid-cols-1 gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]/45 p-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="reg-org-name" required>
                    Organization name
                  </Label>
                  <div className="relative">
                    <Building2
                      className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                      aria-hidden="true"
                    />
                    <Input
                      id="reg-org-name"
                      placeholder="Metro Express"
                      className="pl-10"
                      hasError={Boolean(errors.organizationName)}
                      {...register('organizationName', {
                        setValueAs: (v: string) =>
                          typeof v === 'string' && v.trim() === '' ? undefined : v,
                      })}
                    />
                  </div>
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
                    {...register('organizationSlug', {
                      setValueAs: (v: string) =>
                        typeof v === 'string' && v.trim() === '' ? undefined : v,
                    })}
                  />
                  {errors.organizationSlug ? (
                    <p className="text-xs text-[var(--status-danger)]">
                      {errors.organizationSlug.message}
                    </p>
                  ) : null}
                </div>
              </div>
            ) : null}

            <Button type="submit" size="lg" className="w-full" isLoading={isLoading}>
              Create Account
            </Button>
          </form>
        </CardContent>
        <CardFooter className="justify-between text-xs text-[var(--text-secondary)]">
          <span>Already registered?</span>
          <Link
            to="/login"
            className="font-semibold text-[var(--accent-primary)] hover:underline"
          >
            Sign in
          </Link>
        </CardFooter>
      </Card>
    </AuthLayout>
  );
}
