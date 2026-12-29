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
import { CustomerBookPage } from '@/features/customer/CustomerBookPage';
import { CustomerOrdersPage } from '@/features/customer/CustomerOrdersPage';
import { DeliveriesPage } from '@/features/deliveries/DeliveriesPage';
import { IntegrationsPage } from '@/features/deliveries/IntegrationsPage';
import { DispatchConsolePage } from '@/features/dispatch/DispatchConsolePage';
import { DriverPortalPage } from '@/features/driver/DriverPortalPage';
import { DriversPage } from '@/features/fleet/DriversPage';
import { HubsPage } from '@/features/fleet/HubsPage';
import { ZonesPage } from '@/features/fleet/ZonesPage';
import { HomePage } from '@/features/foundation/HomePage';
import { LoginPage } from '@/features/foundation/LoginPage';
import { NotFoundPage } from '@/features/foundation/NotFoundPage';
import { RegisterPage } from '@/features/foundation/RegisterPage';
import { PlatformAuditLogsPage } from '@/features/platform/PlatformAuditLogsPage';
import { PlatformOrganizationsPage } from '@/features/platform/PlatformOrganizationsPage';
import { PublicTrackingPage } from '@/features/tracking/PublicTrackingPage';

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
      { path: 'track/:trackingToken', element: <PublicTrackingPage /> },
      { path: 'unauthorized', element: <UnauthorizedPage /> },
      {
        path: 'customer/book',
        element: (
          <RequireAuth>
            <CustomerBookPage />
          </RequireAuth>
        ),
      },
      {
        path: 'customer/orders',
        element: (
          <RequireAuth>
            <CustomerOrdersPage />
          </RequireAuth>
        ),
      },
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
        path: 'app/hubs',
        element: (
          <RequirePermission permission={PERMISSIONS.HUBS_READ}>
            <HubsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'app/zones',
        element: (
          <RequirePermission permission={PERMISSIONS.ZONES_READ}>
            <ZonesPage />
          </RequirePermission>
        ),
      },
      {
        path: 'app/drivers',
        element: (
          <RequirePermission permission={PERMISSIONS.DRIVERS_READ}>
            <DriversPage />
          </RequirePermission>
        ),
      },
      {
        path: 'app/deliveries',
        element: (
          <RequirePermission permission={PERMISSIONS.DELIVERIES_READ}>
            <DeliveriesPage />
          </RequirePermission>
        ),
      },
      {
        path: 'app/dispatch',
        element: (
          <RequirePermission permission={PERMISSIONS.DISPATCH_READ}>
            <DispatchConsolePage />
          </RequirePermission>
        ),
      },
      {
        path: 'app/integrations',
        element: (
          <RequirePermission permission={PERMISSIONS.APIKEYS_MANAGE}>
            <IntegrationsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'driver',
        element: (
          <RequirePermission permission={PERMISSIONS.DRIVERS_SELF_MANAGE}>
            <DriverPortalPage />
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
