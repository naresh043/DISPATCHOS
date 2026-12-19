import { createBrowserRouter, type RouteObject } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { HomePage } from '@/features/foundation/HomePage';
import { LoginPage } from '@/features/foundation/LoginPage';
import { NotFoundPage } from '@/features/foundation/NotFoundPage';
import { RegisterPage } from '@/features/foundation/RegisterPage';

/**
 * Modular route tree prepared for future portal route groups:
 * - /admin/* (Super Admin Portal)
 * - /app/* (Business & Operations Portal)
 * - /driver/* (Delivery Partner Mobile Portal)
 * - /customer/* & /track/:trackingToken (Customer Portal & Public Tracking)
 */
export const appRoutes: RouteObject[] = [
  {
    path: '/',
    element: <AppShell />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'login', element: <LoginPage /> },
      { path: 'register', element: <RegisterPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

export function createAppRouter() {
  return createBrowserRouter(appRoutes);
}
