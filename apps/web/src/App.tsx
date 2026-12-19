import { useMemo } from 'react';
import { RouterProvider } from 'react-router-dom';
import { AppProviders } from './app/providers';
import { createAppRouter } from './app/router';

export function App() {
  const router = useMemo(() => createAppRouter(), []);

  return (
    <AppProviders enableAuthBootstrap>
      <RouterProvider router={router} />
    </AppProviders>
  );
}

export default App;
