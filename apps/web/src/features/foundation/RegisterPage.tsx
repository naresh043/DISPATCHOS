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

export function RegisterPage() {
  return (
    <div className="mx-auto max-w-md py-6">
      <Card>
        <CardHeader>
          <CardTitle>Create a DispatchOS Account</CardTitle>
          <CardDescription>
            Placeholder route shell — onboarding &amp; tenant provisioning arrive in Phase 2.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Alert variant="info">
            Registration &amp; organization creation endpoints will be connected in Phase 2.
          </Alert>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="reg-name" required>
                Full name
              </Label>
              <Input id="reg-name" placeholder="Jane Doe" autoComplete="name" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reg-email" required>
                Work email
              </Label>
              <Input
                id="reg-email"
                type="email"
                placeholder="ops@company.com"
                autoComplete="email"
              />
            </div>
            <Button type="submit" className="w-full" disabled>
              Register (Phase 2)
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
