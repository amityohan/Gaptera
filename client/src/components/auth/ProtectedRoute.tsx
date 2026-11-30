import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../../hooks/useAuth';
import { SessionErrorView } from './SessionErrorView';

export function ProtectedRoute() {
  const { isAuthenticated, isLoading, sessionError, refreshSession } =
    useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div
        role="status"
        className="flex min-h-screen items-center justify-center bg-canvas text-sm font-medium text-text-secondary"
      >
        Checking session...
      </div>
    );
  }

  if (sessionError) {
    return (
      <SessionErrorView
        message={sessionError}
        onRetry={() => void refreshSession()}
      />
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <Outlet />;
}
