import type { PropsWithChildren } from 'react';
import { Provider } from 'react-redux';
import { ErrorBoundary } from '@/components/feedback/ErrorBoundary';
import { ToastViewport } from '@/components/feedback/ToastViewport';
import { AuthBootstrap } from '@/features/auth/AuthBootstrap';
import { store as defaultStore, type AppStore } from './store';
import { ThemeProvider } from '@/features/theme/ThemeProvider';

export interface AppProvidersProps extends PropsWithChildren {
  store?: AppStore;
  enableAuthBootstrap?: boolean;
}

export function AppProviders({
  children,
  store = defaultStore,
  enableAuthBootstrap = false,
}: AppProvidersProps) {
  return (
    <Provider store={store}>
      <ThemeProvider>
        <ErrorBoundary>
          {enableAuthBootstrap ? (
            <AuthBootstrap>{children}</AuthBootstrap>
          ) : (
            children
          )}
          <ToastViewport />
        </ErrorBoundary>
      </ThemeProvider>
    </Provider>
  );
}
