import type { PropsWithChildren } from 'react';
import { Provider } from 'react-redux';
import { ErrorBoundary } from '@/components/feedback/ErrorBoundary';
import { ToastViewport } from '@/components/feedback/ToastViewport';
import { store as defaultStore, type AppStore } from './store';
import { ThemeProvider } from '@/features/theme/ThemeProvider';

export interface AppProvidersProps extends PropsWithChildren {
  store?: AppStore;
}

export function AppProviders({
  children,
  store = defaultStore,
}: AppProvidersProps) {
  return (
    <Provider store={store}>
      <ThemeProvider>
        <ErrorBoundary>
          {children}
          <ToastViewport />
        </ErrorBoundary>
      </ThemeProvider>
    </Provider>
  );
}
