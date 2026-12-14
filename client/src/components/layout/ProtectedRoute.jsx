import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { FullPageSpinner } from '../ui/Spinner';
import { ErrorState } from '../ui/States';

export function ProtectedRoute() {
  const { user, isLoading, error, retry } = useAuth();

  if (isLoading) return <FullPageSpinner label="Checking your session…" />;
  if (error) return <ErrorState className="min-h-screen" message={error.message} onRetry={retry} />;
  if (!user) return <Navigate to="/login" replace />;
  return <Outlet />;
}
