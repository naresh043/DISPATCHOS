import { ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { buttonVariants } from '@/shared/components/ui/Button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/Card';

export function UnauthorizedPage() {
  return (
    <div className="mx-auto max-w-lg py-12">
      <Card>
        <CardHeader>
          <ShieldAlert
            className="mb-1 h-6 w-6 text-[var(--status-danger)]"
            aria-hidden="true"
          />
          <CardTitle as="h1">Access Denied</CardTitle>
          <CardDescription>
            You do not have permission to view this page with your current role or organization context.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Link to="/" className={buttonVariants({ variant: 'primary' })}>
            Go to Overview
          </Link>
          <Link to="/profile" className={buttonVariants({ variant: 'outline' })}>
            View Profile
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
