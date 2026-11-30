import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../../hooks/useAuth';
import { SessionErrorView } from './SessionErrorView';

interface RedirectState {
  from?: {
    pathname?: string;
    search?: string;
    hash?: string;
  };
}

function getRedirectTarget(state: unknown): string {
  const from = (state as RedirectState | null)?.from;
  if (!from?.pathname) {
    return '/';
  }
  if (from.pathname === '/login' || from.pathname === '/register') {
    return '/';
  }
  return `${from.pathname}${from.search ?? ''}${from.hash ?? ''}`;
}

export function PublicOnlyRoute() {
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

  if (isAuthenticated) {
    return <Navigate to={getRedirectTarget(location.state)} replace />;
  }

  return <Outlet />;
}
