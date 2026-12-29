import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import {
  hasPermissionInList,
  type GlobalRole,
  type Permission,
} from '@dispatchos/shared';
import { useAppSelector } from '@/app/hooks';
import { Spinner } from '@/shared/components/feedback/Spinner';

function AuthLoadingFallback() {
  return (
    <div className="flex min-h-48 items-center justify-center py-12">
      <Spinner size="lg" label="Verifying session" />
    </div>
  );
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const location = useLocation();
  const { accessToken, session, isInitialized } = useAppSelector(
    (state) => state.auth
  );

  if (!isInitialized) {
    return <AuthLoadingFallback />;
  }

  if (!accessToken || !session) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return <>{children}</>;
}

export function RequirePermission({
  permission,
  children,
}: {
  permission: Permission;
  children: ReactNode;
}) {
  const location = useLocation();
  const { accessToken, session, isInitialized } = useAppSelector(
    (state) => state.auth
  );

  if (!isInitialized) {
    return <AuthLoadingFallback />;
  }

  if (!accessToken || !session) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (!hasPermissionInList(session.permissions, permission)) {
    return <Navigate to="/unauthorized" replace />;
  }

  return <>{children}</>;
}

export function RequireGlobalRole({
  role,
  children,
}: {
  role: GlobalRole;
  children: ReactNode;
}) {
  const location = useLocation();
  const { accessToken, session, isInitialized } = useAppSelector(
    (state) => state.auth
  );

  if (!isInitialized) {
    return <AuthLoadingFallback />;
  }

  if (!accessToken || !session) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (session.user.globalRole !== role) {
    return <Navigate to="/unauthorized" replace />;
  }

  return <>{children}</>;
}
