import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setUnauthorizedHandler } from './api/axios';
import { queryKeys } from './api/queries';
import { AuthProvider } from './context/AuthContext';
import App from './App';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      // Retry network/5xx errors twice; never retry 4xx (auth, validation, not found).
      retry: (failureCount, error) => (!error.status || error.status >= 500) && failureCount < 2,
    },
  },
});

// Any 401 from the API means the session is gone: clear the user so routes redirect to /login.
setUnauthorizedHandler(() => queryClient.setQueryData(queryKeys.me, null));

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>
);
