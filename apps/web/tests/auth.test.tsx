import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  ERROR_CODES,
  GLOBAL_ROLES,
  PERMISSIONS,
  TENANT_ROLES,
  type AuthSessionDto,
} from '@dispatchos/shared';
import { createAppStore } from '@/app/store';
import { setCredentials } from '@/features/auth/authSlice';
import { baseQueryWithReauth, resetRefreshMutexForTests } from '@/shared/api/baseApi';
import { renderAppRoute } from './test-utils';

const sampleSession: AuthSessionDto = {
  user: {
    id: '507f1f77bcf86cd799439011',
    firstName: 'Ada',
    lastName: 'Lovelace',
    email: 'ada@acme.com',
    name: 'Ada Lovelace',
    phone: '+91 9876543210',
    avatarUrl: null,
    isEmailVerified: true,
    isActive: true,
    globalRole: GLOBAL_ROLES.USER,
    status: 'ACTIVE',
    lastLoginAt: '2026-12-19T00:00:00.000Z',
    passwordChangedAt: null,
    savedAddresses: [],
    createdAt: '2026-12-19T00:00:00.000Z',
    updatedAt: '2026-12-19T00:00:00.000Z',
  },
  activeOrganizationId: '507f1f77bcf86cd799439022',
  activeOrganization: {
    id: '507f1f77bcf86cd799439022',
    name: 'Acme Fleet',
    slug: 'acme-fleet',
    status: 'ACTIVE',
    role: TENANT_ROLES.BUSINESS_OWNER,
    membershipStatus: 'ACTIVE',
    hubIds: [],
  },
  tenantRole: TENANT_ROLES.BUSINESS_OWNER,
  hubIds: [],
  permissions: [
    PERMISSIONS.ORG_READ,
    PERMISSIONS.ORG_WRITE,
    PERMISSIONS.MEMBERS_READ,
    PERMISSIONS.MEMBERS_WRITE,
    PERMISSIONS.NOTIFICATIONS_READ,
  ],
  availableOrganizations: [
    {
      id: '507f1f77bcf86cd799439022',
      name: 'Acme Fleet',
      slug: 'acme-fleet',
      status: 'ACTIVE',
      role: TENANT_ROLES.BUSINESS_OWNER,
      membershipStatus: 'ACTIVE',
      hubIds: [],
    },
  ],
};

describe('Phase 2 — Frontend Auth, Guards, Profile & Single-Flight Refresh Mutex', () => {
  it('stores accessToken strictly in Redux memory (never localStorage/sessionStorage) on login', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(
        JSON.stringify({
          success: true,
          message: 'Logged in',
          data: {
            accessToken: 'jwt-memory-only-token',
            expiresInSeconds: 900,
            session: sampleSession,
          },
          meta: { requestId: 'req-login' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const { store } = renderAppRoute(['/login']);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/Email address/i), 'ada@acme.com');
    await user.type(screen.getByLabelText(/^Password/i), 'StrongPassword123!');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));

    await waitFor(() => {
      expect(store.getState().auth.accessToken).toBe('jwt-memory-only-token');
    });
    expect(window.localStorage.getItem('accessToken')).toBeNull();
    expect(window.sessionStorage.getItem('accessToken')).toBeNull();
    expect(window.localStorage.length).toBeLessThanOrEqual(1); // only theme key if set
  });

  it('guards protected routes and redirects unauthorized tenant users away from /admin/*', async () => {
    const unauthStore = createAppStore();
    unauthStore.dispatch({ type: 'auth/setAuthInitialized', payload: true });
    renderAppRoute(['/profile'], { store: unauthStore });
    expect(screen.getByText(/Sign in to DispatchOS/i)).toBeInTheDocument();

    const tenantStore = createAppStore();
    tenantStore.dispatch(
      setCredentials({
        accessToken: 'tenant-token',
        expiresInSeconds: 900,
        session: sampleSession,
      })
    );
    renderAppRoute(['/admin/organizations'], { store: tenantStore });
    expect(screen.getByText('Access Denied')).toBeInTheDocument();
  });

  it('serializes concurrent 401 calls through a single-flight /auth/refresh mutex without infinite retry loops', async () => {
    resetRefreshMutexForTests();
    let refreshCalls = 0;
    let protectedAttempt = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 25));
        return new Response(
          JSON.stringify({
            success: true,
            message: 'Refreshed',
            data: {
              accessToken: 'new-rotated-jwt',
              expiresInSeconds: 900,
              session: sampleSession,
            },
            meta: { requestId: 'req-ref' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      protectedAttempt += 1;
      const authHeader =
        input instanceof Request ? input.headers.get('Authorization') : null;
      if (authHeader === 'Bearer new-rotated-jwt') {
        return new Response(
          JSON.stringify({
            success: true,
            message: 'OK',
            data: { ok: true },
            meta: { requestId: `req-ok-${protectedAttempt}` },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          success: false,
          message: 'Expired',
          error: { code: ERROR_CODES.AUTH_TOKEN_EXPIRED },
          meta: { requestId: `req-401-${protectedAttempt}` },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const store = createAppStore();
    store.dispatch(
      setCredentials({
        accessToken: 'expired-jwt',
        expiresInSeconds: 900,
        session: sampleSession,
      })
    );

    const api = {
      signal: new AbortController().signal,
      abort: () => {},
      dispatch: store.dispatch,
      getState: store.getState,
      extra: undefined,
      endpoint: 'getCurrentOrganization',
      type: 'query' as const,
    };

    const [r1, r2, r3] = await Promise.all([
      baseQueryWithReauth('/organizations/current', api, {}),
      baseQueryWithReauth('/organizations/members', api, {}),
      baseQueryWithReauth('/auth/me', api, {}),
    ]);

    expect(refreshCalls).toBe(1);
    expect(r1.error).toBeUndefined();
    expect(r2.error).toBeUndefined();
    expect(r3.error).toBeUndefined();
    expect(store.getState().auth.accessToken).toBe('new-rotated-jwt');

    // Verify /auth/login 401 never triggers refresh loop
    const beforeRefreshCalls = refreshCalls;
    await baseQueryWithReauth({ url: '/auth/login', method: 'POST', body: {} }, api, {});
    expect(refreshCalls).toBe(beforeRefreshCalls);
  });

  it('renders ProfilePage with organizations and effective permissions', () => {
    const store = createAppStore();
    store.dispatch(
      setCredentials({
        accessToken: 'valid-jwt',
        expiresInSeconds: 900,
        session: sampleSession,
      })
    );
    renderAppRoute(['/profile'], { store });
    expect(screen.getByText('Account Profile')).toBeInTheDocument();
    expect(screen.getAllByText('Acme Fleet').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('org.read')).toBeInTheDocument();
  });

  it('registers a CUSTOMER account on /register without validating hidden organization fields', async () => {
    let submittedBody: Record<string, unknown> | null = null;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.endsWith('/auth/register')) {
        const raw =
          input instanceof Request ? await input.text() : String(init?.body ?? '{}');
        submittedBody = JSON.parse(raw) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            success: true,
            message: 'Registered',
            data: {
              accessToken: 'customer-jwt',
              expiresInSeconds: 900,
              session: {
                ...sampleSession,
                activeOrganizationId: null,
                activeOrganization: null,
                tenantRole: null,
                availableOrganizations: [],
              },
            },
            meta: { requestId: 'req-reg' },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({ success: true, message: 'OK', data: [], meta: { requestId: 'r' } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    renderAppRoute(['/register']);
    const user = userEvent.setup();

    await user.selectOptions(screen.getByLabelText(/Account type/i), 'CUSTOMER');
    await user.type(screen.getByLabelText(/First name/i), 'Maya');
    await user.type(screen.getByLabelText(/Email/i), 'maya@example.com');
    await user.type(screen.getByLabelText(/Phone number/i), '9876543210');
    await user.type(screen.getByLabelText(/^Password/i), 'DispatchDemo123!');
    await user.click(screen.getByRole('button', { name: 'Create Account' }));

    await waitFor(() => {
      expect(submittedBody).not.toBeNull();
    });
    expect(submittedBody).toMatchObject({
      accountType: 'CUSTOMER',
      firstName: 'Maya',
      email: 'maya@example.com',
      phone: '9876543210',
    });
    expect(submittedBody).not.toHaveProperty('organizationName');
    expect(submittedBody).not.toHaveProperty('organizationSlug');
  });
});
