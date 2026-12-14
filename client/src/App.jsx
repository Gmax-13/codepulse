import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { AppShell } from './components/layout/AppShell';
import { FullPageSpinner } from './components/ui/Spinner';
import Login from './pages/Login';

// Route-level code splitting: the chart library only loads with the dashboard.
const Repos = lazy(() => import('./pages/Repos'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Wrapped = lazy(() => import('./pages/Wrapped'));

export default function App() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<ProtectedRoute />}>
          {/* Full-screen experience, outside the app header */}
          <Route path="/repos/:repoId/wrapped" element={<Wrapped />} />
          <Route element={<AppShell />}>
            <Route path="/repos" element={<Repos />} />
            <Route path="/repos/:repoId" element={<Dashboard />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/repos" replace />} />
      </Routes>
    </Suspense>
  );
}
