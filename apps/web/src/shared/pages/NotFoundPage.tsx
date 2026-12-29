import { Link } from 'react-router-dom';
import { Badge } from '@/shared/components/ui/Badge';
import { buttonVariants } from '@/shared/components/ui/Button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/Card';

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-lg py-12">
      <Card>
        <CardHeader>
          <div className="mb-1">
            <Badge variant="warning">404</Badge>
          </div>
          <CardTitle>Page Not Found</CardTitle>
          <CardDescription>
            The route you requested does not exist in DispatchOS.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link to="/" className={buttonVariants({ variant: 'primary' })}>
            Return to Overview
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
