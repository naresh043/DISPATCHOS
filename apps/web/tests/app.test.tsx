import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ERROR_CODES } from '@dispatchos/shared';
import App from '@/App';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { createAppStore } from '@/app/store';
import { parseWebEnv } from '@/config/env';
import { pushToast } from '@/features/notifications/toastSlice';
import { normalizeApiError, unwrapApiResponse } from '@/services/api/baseApi';
import { renderAppRoute, renderWithProviders } from './test-utils';

function ReduxHooksProbe() {
  const dispatch = useAppDispatch();
  const count = useAppSelector((state) => state.toasts.items.length);
  return (
    <div>
      <span data-testid="toast-count">{count}</span>
      <button
        type="button"
        onClick={() => dispatch(pushToast({ title: 'Hook Probe' }))}
      >
        Push
      </button>
    </div>
  );
}

describe('Phase 1.4 — Application, Store, RTK Query & Routing', () => {
  it('validates web environment configuration without hardcoded prod URLs', () => {
    const devEnv = parseWebEnv({}, { isProd: false });
    expect(devEnv.VITE_API_BASE_URL).toBe('http://localhost:4000/api/v1');

    const prodEnv = parseWebEnv({}, { isProd: true });
    expect(prodEnv.VITE_API_BASE_URL).toBe('/api/v1');

    expect(() =>
      parseWebEnv({ VITE_API_BASE_URL: 'ftp://invalid-url' })
    ).toThrow();
  });

  it('initializes Redux store, RTK Query reducer, and typed hooks cleanly', async () => {
    const user = userEvent.setup();
    const store = createAppStore();
    expect(store.getState().theme.preference).toBe('system');
    expect(store.getState().api).toBeDefined();

    renderWithProviders(<ReduxHooksProbe />, { store });
    expect(screen.getByTestId('toast-count')).toHaveTextContent('0');

    await user.click(screen.getByRole('button', { name: 'Push' }));
    expect(screen.getByTestId('toast-count')).toHaveTextContent('1');
  });

  it('normalizes @dispatchos/shared API errors and unwraps success responses', () => {
    const unwrapped = unwrapApiResponse({
      success: true,
      message: 'OK',
      data: { healthy: true },
      meta: { requestId: 'req-1' },
    });
    expect(unwrapped).toEqual({ healthy: true });

    const normalized = normalizeApiError({
      status: 403,
      data: {
        success: false,
        message: 'Tenant access denied',
        error: { code: ERROR_CODES.TENANT_CROSS_ACCESS_DENIED },
        meta: { requestId: 'req-2' },
      },
    });
    expect(normalized.code).toBe(ERROR_CODES.TENANT_CROSS_ACCESS_DENIED);
    expect(normalized.requestId).toBe('req-2');

    const networkErr = normalizeApiError({
      status: 'FETCH_ERROR',
      error: 'TypeError: Failed to fetch',
    });
    expect(networkErr.code).toBe(ERROR_CODES.SERVICE_UNAVAILABLE);
  });

  it('renders App root and navigates across Home, Login, Register, and NotFound fallback', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (url.includes('/auth/refresh')) {
        return new Response(
          JSON.stringify({
            success: false,
            message: 'No active session',
            error: { code: ERROR_CODES.AUTH_TOKEN_INVALID },
            meta: { requestId: 'req-refresh' },
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          success: true,
          message: 'DispatchOS API is healthy',
          data: {
            status: 'ok',
            service: '@dispatchos/api',
            environment: 'test',
            uptimeSeconds: 12,
            timestamp: '2026-12-19T00:00:00.000Z',
          },
          meta: { requestId: 'req-health' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    render(<App />);
    const heroHeading = await screen.findByRole('heading', { level: 1 });
    expect(heroHeading).toHaveTextContent(/One Platform\.\s*Every Delivery\./i);

    await waitFor(() => {
      expect(screen.getByText('Connected')).toBeInTheDocument();
    });

    const user = userEvent.setup();
    const nav = screen.getByRole('navigation', { name: 'Primary navigation' });
    await user.click(within(nav).getByRole('link', { name: 'Sign In' }));
    expect(screen.getByText(/Sign in to DispatchOS/i)).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Create workspace' }));
    expect(screen.getByText(/Create a DispatchOS Account/i)).toBeInTheDocument();
  });

  it('renders NotFoundPage for unknown routes', () => {
    renderAppRoute(['/unknown/non-existent-route']);
    expect(screen.getByText('404')).toBeInTheDocument();
    expect(screen.getByText('Page Not Found')).toBeInTheDocument();
  });
});
