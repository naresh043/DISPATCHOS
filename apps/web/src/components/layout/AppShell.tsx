import { GLOBAL_ROLES, PERMISSIONS, hasPermissionInList } from '@dispatchos/shared';
import { Truck } from 'lucide-react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAppSelector } from '@/app/hooks';
import { webEnv } from '@/config/env';
import { ThemeToggle } from '@/features/theme/ThemeToggle';
import { cn } from '@/utils/cn';

interface NavItem {
  to: string;
  label: string;
  end: boolean;
}

export function AppShell() {
  const session = useAppSelector((state) => state.auth.session);
  const accessToken = useAppSelector((state) => state.auth.accessToken);
  const isAuthenticated = Boolean(session && accessToken);

  const navItems: NavItem[] = [{ to: '/', label: 'Overview', end: true }];

  if (!isAuthenticated) {
    navItems.push(
      { to: '/login', label: 'Sign In', end: false },
      { to: '/register', label: 'Register', end: false }
    );
  } else if (session) {
    if (hasPermissionInList(session.permissions, PERMISSIONS.ORG_READ)) {
      navItems.push({ to: '/app', label: 'Workspace', end: true });
      navItems.push({ to: '/app/settings', label: 'Settings', end: false });
    }
    if (hasPermissionInList(session.permissions, PERMISSIONS.MEMBERS_READ)) {
      navItems.push({ to: '/app/team', label: 'Team', end: false });
    }
    if (session.user.globalRole === GLOBAL_ROLES.SUPER_ADMIN) {
      navItems.push(
        { to: '/admin/organizations', label: 'Orgs', end: false },
        { to: '/admin/audit-logs', label: 'Audit', end: false }
      );
    }
    navItems.push({ to: '/profile', label: 'Profile', end: false });
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 sm:h-14 sm:flex-nowrap sm:px-6 sm:py-0">
          <Link
            to="/"
            className="order-1 inline-flex shrink-0 items-center gap-2 text-sm font-semibold tracking-tight text-[var(--text-primary)]"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-foreground)]">
              <Truck className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>{webEnv.VITE_APP_NAME}</span>
          </Link>

          <nav
            aria-label="Primary navigation"
            className="order-3 flex w-full items-center gap-1 overflow-x-auto sm:order-2 sm:mr-auto sm:ml-2 sm:w-auto sm:overflow-visible"
          >
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-[var(--bg-muted)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]/60 hover:text-[var(--text-primary)]'
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="order-2 shrink-0 sm:order-3">
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <Outlet />
      </main>

      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] py-4">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 text-xs text-[var(--text-muted)] sm:flex-row sm:px-6">
          <span>DispatchOS — Multi-Tenant Last-Mile Delivery &amp; Fleet Dispatch</span>
          <span>Auth, RBAC &amp; Multi-Tenancy (Phase 2)</span>
        </div>
      </footer>
    </div>
  );
}
