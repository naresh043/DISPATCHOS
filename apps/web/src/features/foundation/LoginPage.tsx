import { Link } from 'react-router-dom';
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

export function LoginPage() {
  return (
    <div className="mx-auto max-w-md py-6">
      <Card>
        <CardHeader>
          <CardTitle>Sign in to DispatchOS</CardTitle>
          <CardDescription>
            Placeholder route shell — full authentication &amp; token rotation arrive in Phase 2.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Alert variant="info">
            Authentication API integration is scheduled for Phase 2.
          </Alert>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="login-email" required>
                Email address
              </Label>
              <Input
                id="login-email"
                type="email"
                placeholder="dispatcher@company.com"
                autoComplete="email"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="login-password" required>
                Password
              </Label>
              <Input
                id="login-password"
                type="password"
                placeholder="Enter password"
                autoComplete="current-password"
              />
            </div>
            <Button type="submit" className="w-full" disabled>
              Sign In (Phase 2)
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
