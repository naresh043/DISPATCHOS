import { createBrowserRouter, type RouteObject } from 'react-router-dom';
import { GLOBAL_ROLES, PERMISSIONS } from '@dispatchos/shared';
import { AppShell } from '@/components/layout/AppShell';
import { AcceptInvitationPage } from '@/features/auth/AcceptInvitationPage';
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage';
import { ProfilePage } from '@/features/auth/ProfilePage';
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage';
import {
  RequireAuth,
  RequireGlobalRole,
  RequirePermission,
} from '@/features/auth/RouteGuards';
import { UnauthorizedPage } from '@/features/auth/UnauthorizedPage';
import { BusinessOverviewPage } from '@/features/business/BusinessOverviewPage';
import { OrganizationSettingsPage } from '@/features/business/OrganizationSettingsPage';
import { TeamMembersPage } from '@/features/business/TeamMembersPage';
import { HomePage } from '@/features/foundation/HomePage';
import { LoginPage } from '@/features/foundation/LoginPage';
import { NotFoundPage } from '@/features/foundation/NotFoundPage';
import { RegisterPage } from '@/features/foundation/RegisterPage';
import { PlatformAuditLogsPage } from '@/features/platform/PlatformAuditLogsPage';
import { PlatformOrganizationsPage } from '@/features/platform/PlatformOrganizationsPage';

/**
 * Modular route tree prepared for future portal route groups:
 * - /app/* (Business & Operations Portal — hubs, zones, drivers, deliveries, dispatch added in Phases 3–5)
 * - /admin/* (Super Admin Portal — plans, analytics, system health added in Phases 8–9)
 * - /driver/* (Delivery Partner Mobile Portal — Phase 6–7)
 * - /customer/* & /track/:trackingToken (Customer Portal & Public Tracking — Phases 4 & 6)
 */
export const appRoutes: RouteObject[] = [
  {
    path: '/',
    element: <AppShell />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'login', element: <LoginPage /> },
      { path: 'register', element: <RegisterPage /> },
      { path: 'forgot-password', element: <ForgotPasswordPage /> },
      { path: 'reset-password', element: <ResetPasswordPage /> },
      { path: 'unauthorized', element: <UnauthorizedPage /> },
      {
        path: 'profile',
        element: (
          <RequireAuth>
            <ProfilePage />
          </RequireAuth>
        ),
      },
      {
        path: 'invitations/accept',
        element: (
          <RequireAuth>
            <AcceptInvitationPage />
          </RequireAuth>
        ),
      },
      {
        path: 'app',
        element: (
          <RequirePermission permission={PERMISSIONS.ORG_READ}>
            <BusinessOverviewPage />
          </RequirePermission>
        ),
      },
      {
        path: 'app/settings',
        element: (
          <RequirePermission permission={PERMISSIONS.ORG_READ}>
            <OrganizationSettingsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'app/team',
        element: (
          <RequirePermission permission={PERMISSIONS.MEMBERS_READ}>
            <TeamMembersPage />
          </RequirePermission>
        ),
      },
      {
        path: 'admin/organizations',
        element: (
          <RequireGlobalRole role={GLOBAL_ROLES.SUPER_ADMIN}>
            <PlatformOrganizationsPage />
          </RequireGlobalRole>
        ),
      },
      {
        path: 'admin/audit-logs',
        element: (
          <RequireGlobalRole role={GLOBAL_ROLES.SUPER_ADMIN}>
            <PlatformAuditLogsPage />
          </RequireGlobalRole>
        ),
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

export function createAppRouter() {
  return createBrowserRouter(appRoutes);
}
