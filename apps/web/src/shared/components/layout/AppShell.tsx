import { GLOBAL_ROLES, PERMISSIONS, hasPermissionInList } from '@dispatchos/shared';
import {
  Bike,
  Building2,
  FileSearch,
  Home,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PackagePlus,
  Pentagon,
  Radar,
  Settings,
  ShoppingBag,
  Smartphone,
  Truck,
  UserCircle2,
  Users,
  Warehouse,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAppSelector } from '@/app/hooks';
import { webEnv } from '@/app/env';
import { ThemeToggle } from '@/shared/theme/ThemeToggle';
import { useLogoutMutation } from '@/shared/api/authApi';
import { useGetHealthQuery } from '@/shared/api/healthApi';
import { cn } from '@/shared/utils/cn';

interface NavEntry {
  to: string;
  label: string;
  end: boolean;
  Icon: typeof Home;
}

interface NavGroup {
  heading: string;
  items: NavEntry[];
}

const ROUTE_SECTIONS: Record<string, string> = {
  '/app': 'Operations',
  '/app/deliveries': 'Operations',
  '/app/dispatch': 'Operations',
  '/app/hubs': 'Operations',
  '/app/zones': 'Operations',
  '/app/drivers': 'Operations',
  '/app/team': 'Organization',
  '/app/integrations': 'Organization',
  '/app/settings': 'Organization',
  '/customer/book': 'Customer Portal',
  '/customer/orders': 'Customer Portal',
  '/driver': 'Rider App',
  '/profile': 'Account',
  '/admin/organizations': 'Platform Admin',
  '/admin/audit-logs': 'Platform Admin',
  '/invitations/accept': 'Workspace',
};

const PUBLIC_FULL_BLEED_PATHS = new Set([
  '/',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
]);

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  const first = parts[0]?.[0] ?? '';
  const second = parts.length > 1 ? parts[parts.length - 1]?.[0] ?? '' : '';
  return (first + second).toUpperCase();
}

export function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const session = useAppSelector((state) => state.auth.session);
  const accessToken = useAppSelector((state) => state.auth.accessToken);
  const isAuthenticated = Boolean(session && accessToken);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [logout, { isLoading: isLoggingOut }] = useLogoutMutation();
  const { data: health } = useGetHealthQuery(undefined, {
    skip: !isAuthenticated,
    pollingInterval: 60_000,
  });

  // Close mobile drawer on route navigation or Escape key
  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const navGroups: NavGroup[] = useMemo(() => {
    if (!isAuthenticated || !session) return [];
    const groups: NavGroup[] = [];

    const opsItems: NavEntry[] = [];
    if (hasPermissionInList(session.permissions, PERMISSIONS.ORG_READ)) {
      opsItems.push({ to: '/app', label: 'Workspace', end: true, Icon: LayoutDashboard });
    }
    if (
      hasPermissionInList(session.permissions, PERMISSIONS.DELIVERIES_READ) &&
      hasPermissionInList(session.permissions, PERMISSIONS.ORG_READ)
    ) {
      opsItems.push({ to: '/app/deliveries', label: 'Deliveries', end: false, Icon: Package });
    }
    if (
      hasPermissionInList(session.permissions, PERMISSIONS.DISPATCH_READ) &&
      hasPermissionInList(session.permissions, PERMISSIONS.ORG_READ)
    ) {
      opsItems.push({ to: '/app/dispatch', label: 'Dispatch', end: false, Icon: Radar });
    }
    if (hasPermissionInList(session.permissions, PERMISSIONS.HUBS_READ)) {
      opsItems.push({ to: '/app/hubs', label: 'Hubs', end: false, Icon: Warehouse });
    }
    if (hasPermissionInList(session.permissions, PERMISSIONS.ZONES_READ)) {
      opsItems.push({ to: '/app/zones', label: 'Zones', end: false, Icon: Pentagon });
    }
    if (hasPermissionInList(session.permissions, PERMISSIONS.DRIVERS_READ)) {
      opsItems.push({ to: '/app/drivers', label: 'Fleet', end: false, Icon: Bike });
    }
    if (opsItems.length > 0) {
      groups.push({ heading: 'Operations', items: opsItems });
    }

    const orgItems: NavEntry[] = [];
    if (hasPermissionInList(session.permissions, PERMISSIONS.MEMBERS_READ)) {
      orgItems.push({ to: '/app/team', label: 'Team', end: false, Icon: Users });
    }
    if (hasPermissionInList(session.permissions, PERMISSIONS.APIKEYS_MANAGE)) {
      orgItems.push({ to: '/app/integrations', label: 'API Keys', end: false, Icon: KeyRound });
    }
    if (hasPermissionInList(session.permissions, PERMISSIONS.ORG_READ)) {
      orgItems.push({ to: '/app/settings', label: 'Settings', end: false, Icon: Settings });
    }
    if (orgItems.length > 0) {
      groups.push({ heading: 'Organization', items: orgItems });
    }

    if (
      session.tenantRole === 'CUSTOMER' ||
      (!hasPermissionInList(session.permissions, PERMISSIONS.ORG_READ) &&
        !hasPermissionInList(session.permissions, PERMISSIONS.DRIVERS_SELF_MANAGE) &&
        session.user.globalRole !== GLOBAL_ROLES.SUPER_ADMIN)
    ) {
      groups.push({
        heading: 'Customer Portal',
        items: [
          { to: '/customer/book', label: 'Book', end: false, Icon: PackagePlus },
          { to: '/customer/orders', label: 'Orders', end: false, Icon: ShoppingBag },
        ],
      });
    }

    if (hasPermissionInList(session.permissions, PERMISSIONS.DRIVERS_SELF_MANAGE)) {
      groups.push({
        heading: 'Rider App',
        items: [{ to: '/driver', label: 'Driver', end: false, Icon: Smartphone }],
      });
    }

    if (session.user.globalRole === GLOBAL_ROLES.SUPER_ADMIN) {
      groups.push({
        heading: 'Platform Admin',
        items: [
          { to: '/admin/organizations', label: 'Orgs', end: false, Icon: Building2 },
          { to: '/admin/audit-logs', label: 'Audit', end: false, Icon: FileSearch },
        ],
      });
    }

    groups.push({
      heading: 'Account',
      items: [
        { to: '/', label: 'Overview', end: true, Icon: Home },
        { to: '/profile', label: 'Profile', end: false, Icon: UserCircle2 },
      ],
    });

    return groups;
  }, [isAuthenticated, session]);

  const mobileBottomItems: NavEntry[] = useMemo(() => {
    const flat = navGroups.flatMap((g) => g.items);
    const preferred = [
      '/app',
      '/app/deliveries',
      '/app/dispatch',
      '/app/hubs',
      '/app/zones',
      '/app/drivers',
      '/customer/book',
      '/customer/orders',
      '/driver',
      '/admin/organizations',
      '/profile',
    ];
    const picked: NavEntry[] = [];
    for (const p of preferred) {
      const match = flat.find((i) => i.to === p);
      if (match && !picked.some((x) => x.to === match.to)) {
        picked.push(match);
      }
      if (picked.length === 4) break;
    }
    return picked;
  }, [navGroups]);

  const isPublicRoute = PUBLIC_FULL_BLEED_PATHS.has(location.pathname);

  const handleLogout = async () => {
    await logout().unwrap().catch(() => {});
    navigate('/login', { replace: true });
  };

  // -------------------------------------------------------------------------
  // Public / Marketing / Auth Chrome
  // -------------------------------------------------------------------------
  if (
    !isAuthenticated ||
    location.pathname === '/' ||
    location.pathname.startsWith('/track/')
  ) {
    const publicLinks: Array<{ to: string; label: string; end: boolean }> = [
      { to: '/', label: 'Overview', end: true },
    ];
    if (!isAuthenticated) {
      publicLinks.push(
        { to: '/login', label: 'Sign In', end: false },
        { to: '/register', label: 'Register', end: false }
      );
    } else if (session) {
      if (hasPermissionInList(session.permissions, PERMISSIONS.ORG_READ)) {
        publicLinks.push({ to: '/app', label: 'Workspace', end: true });
      }
      if (hasPermissionInList(session.permissions, PERMISSIONS.DRIVERS_SELF_MANAGE)) {
        publicLinks.push({ to: '/driver', label: 'Driver', end: false });
      }
      if (session.user.globalRole === GLOBAL_ROLES.SUPER_ADMIN) {
        publicLinks.push({ to: '/admin/organizations', label: 'Orgs', end: false });
      }
      publicLinks.push({ to: '/profile', label: 'Profile', end: false });
    }

    return (
      <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)]/80 bg-[var(--bg-surface)]/85 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:gap-3 sm:px-6 lg:px-8">
            <Link
              to="/"
              className="inline-flex shrink-0 items-center gap-2 font-[family-name:var(--font-display)] text-sm font-extrabold tracking-tight sm:gap-2.5 sm:text-base"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-[var(--shadow-sm)] sm:h-9 sm:w-9">
                <Truck className="h-4 w-4 sm:h-4.5 sm:w-4.5" aria-hidden="true" />
              </span>
              <span className="text-[var(--text-primary)]">{webEnv.VITE_APP_NAME}</span>
            </Link>

            <nav
              aria-label="Primary navigation"
              className="flex shrink-0 items-center gap-1 sm:gap-1.5"
            >
              {publicLinks.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'whitespace-nowrap rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors sm:px-3 sm:text-sm',
                      (item.to === '/' || (item.to === '/profile' && publicLinks.length > 2)) &&
                        'hidden sm:inline-flex',
                      isActive
                        ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]'
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>

            <div className="shrink-0">
              <ThemeToggle />
            </div>
          </div>
        </header>

        <main
          className={cn(
            'flex-1',
            isPublicRoute
              ? 'w-full'
              : 'mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8'
          )}
        >
          <Outlet />
        </main>

        <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 py-6 text-xs text-[var(--text-muted)] sm:flex-row sm:px-6 lg:px-8">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
              <span className="font-semibold text-[var(--text-secondary)]">DispatchOS</span>
              <span>· Multi-Tenant Last-Mile Delivery &amp; Fleet Dispatch SaaS</span>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <span>MongoDB Atlas M0 · Leaflet · OpenStreetMap</span>
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-muted)] px-2.5 py-0.5 font-mono text-[10px] font-semibold">
                v0.7.0 · ₹0 Stack
              </span>
            </div>
          </div>
        </footer>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Authenticated SaaS Portal Shell (Desktop Sidebar + Mobile Drawer & Tabs)
  // -------------------------------------------------------------------------
  const currentSection = ROUTE_SECTIONS[location.pathname] ?? 'Workspace';
  const org = session?.activeOrganization;
  const userName = session?.user.name ?? 'User';

  const sidebarContent = (
    <div className="flex h-full flex-col">
      {/* Brand header */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-5">
        <Link
          to="/"
          className="inline-flex items-center gap-2.5 font-[family-name:var(--font-display)] text-base font-extrabold tracking-tight"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-[var(--shadow-sm)]">
            <Truck className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <span className="flex flex-col leading-none">
            <span>{webEnv.VITE_APP_NAME}</span>
            <span className="mt-1 text-[10px] font-semibold uppercase tracking-widest text-[var(--accent-secondary)]">
              Ops Cloud
            </span>
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Close navigation menu"
          className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-muted)] lg:hidden"
        >
          <X className="h-4.5 w-4.5" aria-hidden="true" />
        </button>
      </div>

      {/* Active Org Context Card */}
      {org ? (
        <div className="mx-3 mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 p-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-primary-soft)] text-xs font-bold text-[var(--accent-primary)]">
              {getInitials(org.name)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                {org.name}
              </p>
              <p className="truncate text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                {org.role.replace(/_/g, ' ')}
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {/* Grouped Navigation */}
      <nav
        aria-label="Primary navigation"
        className="flex-1 space-y-5 overflow-y-auto px-3 py-5"
      >
        {navGroups.map((group) => (
          <div key={group.heading} className="space-y-1">
            <p className="px-3 text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)]">
              {group.heading}
            </p>
            {group.items.map(({ to, label, end, Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-150',
                    isActive
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-foreground)] shadow-[var(--shadow-sm)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={cn(
                        'h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-105',
                        isActive ? 'text-white' : 'text-[var(--text-muted)] group-hover:text-[var(--accent-primary)]'
                      )}
                      aria-hidden="true"
                    />
                    <span className="truncate">{label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      {/* Bottom User Card */}
      <div className="shrink-0 border-t border-[var(--border-subtle)] p-3">
        <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-muted)]/60 p-2.5">
          <Link to="/profile" className="flex min-w-0 flex-1 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 text-xs font-bold text-white">
              {getInitials(userName)}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                {userName}
              </p>
              <p className="truncate text-[10px] text-[var(--text-muted)]">
                {session?.user.email}
              </p>
            </div>
          </Link>
          <button
            type="button"
            disabled={isLoggingOut}
            onClick={() => void handleLogout()}
            title="Sign out"
            aria-label="Sign out"
            className="shrink-0 cursor-pointer rounded-lg p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--status-danger)]"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] lg:sticky lg:top-0 lg:block lg:h-dvh">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Out Drawer */}
      {drawerOpen ? (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px]"
            aria-hidden="true"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 h-full w-72 max-w-[82dvw] border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] shadow-[var(--shadow-md)]">
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Command Bar */}
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-muted)] lg:hidden"
            >
              <Menu className="h-4.5 w-4.5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <p className="truncate font-[family-name:var(--font-display)] text-sm font-bold tracking-tight sm:text-base">
                {currentSection}
              </p>
              {org ? (
                <p className="hidden truncate text-[11px] text-[var(--text-muted)] sm:block">
                  {org.name} · <span className="font-mono">{org.slug}</span>
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
            <span
              className={cn(
                'hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold sm:inline-flex',
                health
                  ? 'border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-muted)] text-[var(--text-muted)]'
              )}
            >
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  health ? 'status-pulse-dot bg-emerald-500' : 'bg-slate-400'
                )}
                aria-hidden="true"
              />
              {health ? 'API Online' : 'Connecting'}
            </span>
            <ThemeToggle />
          </div>
        </header>

        {/* Scrollable Content Area (extra bottom padding on mobile for bottom nav bar) */}
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:py-8 lg:pb-10">
          <Outlet />
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar (Quick-Commerce App Feel) */}
      {mobileBottomItems.length > 0 ? (
        <nav
          aria-label="Quick navigation"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
        >
          <div className="mx-auto flex max-w-md items-stretch justify-around">
            {mobileBottomItems.map(({ to, label, end, Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-14 flex-1 flex-col items-center justify-center gap-1 px-1 text-[10px] font-semibold transition-colors',
                    isActive
                      ? 'text-[var(--accent-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  )
                }
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span className="truncate">{label}</span>
              </NavLink>
            ))}
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="flex min-h-14 flex-1 cursor-pointer flex-col items-center justify-center gap-1 px-1 text-[10px] font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
              <span>More</span>
            </button>
          </div>
        </nav>
      ) : null}
    </div>
  );
}
