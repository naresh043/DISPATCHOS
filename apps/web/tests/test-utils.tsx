import { render, type RenderOptions } from '@testing-library/react';
import type { ReactElement } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { AppProviders } from '@/app/providers';
import { appRoutes } from '@/app/router';
import { createAppStore, type AppStore, type RootState } from '@/app/store';

export function renderWithProviders(
  ui: ReactElement,
  options?: {
    preloadedState?: Partial<RootState>;
    store?: AppStore;
  } & Omit<RenderOptions, 'wrapper'>
) {
  const store = options?.store ?? createAppStore(options?.preloadedState);
  return {
    store,
    ...render(<AppProviders store={store}>{ui}</AppProviders>, options),
  };
}

export function renderAppRoute(
  initialEntries: string[] = ['/'],
  options?: { preloadedState?: Partial<RootState>; store?: AppStore }
) {
  const store = options?.store ?? createAppStore(options?.preloadedState);
  const router = createMemoryRouter(appRoutes, { initialEntries });

  return {
    store,
    router,
    ...render(
      <AppProviders store={store}>
        <RouterProvider router={router} />
      </AppProviders>
    ),
  };
}
