import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { ProtectedRoute } from '../components/auth/ProtectedRoute';
import { PublicOnlyRoute } from '../components/auth/PublicOnlyRoute';
import { AuthProvider } from '../context/AuthContext';
import { useAuth } from '../hooks/useAuth';
import { ApiError } from '../services/api';
import * as authService from '../services/auth.service';
import type { User } from '../types/api';

const TEST_USER: User = {
  id: 'user-123',
  name: 'Sam Miller',
  email: 'sam@gaptera.dev',
  createdAt: '2026-11-29T00:00:00.000Z',
};

function AuthHarness() {
  const { user, isLoading, isAuthenticated, sessionError, login, register, logout } =
    useAuth();

  return (
    <div>
      <p data-testid="loading">{String(isLoading)}</p>
      <p data-testid="authenticated">{String(isAuthenticated)}</p>
      <p data-testid="user-email">{user?.email ?? 'none'}</p>
      <p data-testid="session-error">{sessionError ?? 'none'}</p>
      <button
        type="button"
        onClick={() =>
          void login({ email: 'sam@gaptera.dev', password: 'Password123!' })
        }
      >
        Trigger Login
      </button>
      <button
        type="button"
        onClick={() =>
          void register({
            name: 'Sam Miller',
            email: 'sam@gaptera.dev',
            password: 'Password123!',
            confirmPassword: 'Password123!',
          })
        }
      >
        Trigger Register
      </button>
      <button type="button" onClick={() => void logout()}>
        Trigger Logout
      </button>
    </div>
  );
}

function LoginLocationProbe() {
  const location = useLocation();
  const fromPath = (location.state as { from?: { pathname?: string } } | null)?.from
    ?.pathname;

  return (
    <div>
      <h1>Sign in</h1>
      <p data-testid="redirect-from">{fromPath ?? 'none'}</p>
    </div>
  );
}

describe('AuthProvider, auth service integration, and route guards', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows initial loading state and hydrates user when /api/auth/me succeeds', async () => {
    let resolveMe!: (value: { user: User }) => void;
    const mePromise = new Promise<{ user: User }>((resolve) => {
      resolveMe = resolve;
    });
    const fetchMeSpy = vi
      .spyOn(authService, 'fetchCurrentUser')
      .mockReturnValue(mePromise);

    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider>
          <Routes>
            <Route element={<ProtectedRoute />}>
              <Route index element={<div>Protected Dashboard</div>} />
            </Route>
            <Route path="/login" element={<div>Login Page</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole('status')).toHaveTextContent('Checking session...');
    expect(screen.queryByText('Protected Dashboard')).not.toBeInTheDocument();
    expect(fetchMeSpy).toHaveBeenCalledOnce();

    resolveMe({ user: TEST_USER });

    await waitFor(() => {
      expect(screen.getByText('Protected Dashboard')).toBeInTheDocument();
    });
  });

  it('treats 401 hydration as unauthenticated without setting sessionError', async () => {
    vi.spyOn(authService, 'fetchCurrentUser').mockRejectedValue(
      new ApiError('Authentication required', 401),
    );

    render(
      <AuthProvider>
        <AuthHarness />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });
    expect(screen.getByTestId('authenticated')).toHaveTextContent('false');
    expect(screen.getByTestId('user-email')).toHaveTextContent('none');
    expect(screen.getByTestId('session-error')).toHaveTextContent('none');
  });

  it('captures network errors separately from unauthenticated 401 responses', async () => {
    vi.spyOn(authService, 'fetchCurrentUser').mockRejectedValue(
      new ApiError('Unable to connect to the server', 0, undefined, true),
    );

    render(
      <AuthProvider>
        <AuthHarness />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });
    expect(screen.getByTestId('authenticated')).toHaveTextContent('false');
    expect(screen.getByTestId('session-error')).toHaveTextContent(
      'Unable to connect to the server',
    );
  });

  it('updates auth state on login, register, and clears state on logout (even if logout request fails)', async () => {
    const user = userEvent.setup();
    vi.spyOn(authService, 'login').mockResolvedValue({ user: TEST_USER });
    vi.spyOn(authService, 'register').mockResolvedValue({ user: TEST_USER });
    vi.spyOn(authService, 'logout').mockRejectedValue(new Error('Network down'));

    render(
      <AuthProvider skipInitialHydration>
        <AuthHarness />
      </AuthProvider>,
    );

    expect(screen.getByTestId('authenticated')).toHaveTextContent('false');

    await user.click(screen.getByRole('button', { name: 'Trigger Login' }));
    expect(screen.getByTestId('authenticated')).toHaveTextContent('true');
    expect(screen.getByTestId('user-email')).toHaveTextContent('sam@gaptera.dev');

    await user.click(screen.getByRole('button', { name: 'Trigger Logout' }));
    expect(screen.getByTestId('authenticated')).toHaveTextContent('false');
    expect(screen.getByTestId('user-email')).toHaveTextContent('none');

    await user.click(screen.getByRole('button', { name: 'Trigger Register' }));
    expect(screen.getByTestId('authenticated')).toHaveTextContent('true');
  });

  it('redirects unauthenticated users from protected routes to /login and preserves intended destination', async () => {
    render(
      <MemoryRouter initialEntries={['/materials']}>
        <AuthProvider initialUser={null} skipInitialHydration>
          <Routes>
            <Route path="/login" element={<LoginLocationProbe />} />
            <Route element={<ProtectedRoute />}>
              <Route path="/materials" element={<div>Materials Secret</div>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByTestId('redirect-from')).toHaveTextContent('/materials');
    expect(screen.queryByText('Materials Secret')).not.toBeInTheDocument();
  });

  it('redirects authenticated users away from public-only routes to "/" and allows unauthenticated access', () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider initialUser={TEST_USER} skipInitialHydration>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(
      screen.getByRole('heading', { level: 1, name: /welcome back, sam/i }),
    ).toBeInTheDocument();

    unmount();

    render(
      <MemoryRouter initialEntries={['/register']}>
        <AuthProvider initialUser={null} skipInitialHydration>
          <Routes>
            <Route element={<PublicOnlyRoute />}>
              <Route path="/register" element={<h1>Register Placeholder</h1>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'Register Placeholder' }),
    ).toBeInTheDocument();
  });

  it('shows retryable session error on network failure without redirecting to /login and retries hydration', async () => {
    const user = userEvent.setup();
    const fetchMeSpy = vi
      .spyOn(authService, 'fetchCurrentUser')
      .mockRejectedValueOnce(
        new ApiError('Unable to connect to the server', 0, undefined, true),
      )
      .mockResolvedValueOnce({
        user: {
          id: 'user-ada',
          name: 'Ada Lovelace',
          email: 'ada@gaptera.dev',
          createdAt: '2026-11-29T00:00:00.000Z',
        },
      });

    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', {
          level: 1,
          name: 'Unable to verify your session',
        }),
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByRole('heading', { level: 1, name: 'Welcome back' }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: 'Welcome back, Ada' }),
      ).toBeInTheDocument();
    });
    expect(fetchMeSpy).toHaveBeenCalledTimes(2);
  });

  it('displays authenticated user identity in shell and redirects to /login on logout', async () => {
    const user = userEvent.setup();
    const logoutSpy = vi
      .spyOn(authService, 'logout')
      .mockResolvedValue({ message: 'Logged out' });

    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider
          initialUser={{
            id: 'user-ada',
            name: 'Ada Lovelace',
            email: 'ada@gaptera.dev',
            createdAt: '2026-11-29T00:00:00.000Z',
          }}
          skipInitialHydration
        >
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'Welcome back, Ada' }),
    ).toBeInTheDocument();

    const header = screen.getByRole('banner');
    expect(within(header).getByText('Ada Lovelace')).toBeInTheDocument();
    expect(within(header).getByText('AL')).toBeInTheDocument();

    await user.click(within(header).getByRole('button', { name: 'Log out' }));

    expect(logoutSpy).toHaveBeenCalledOnce();
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: 'Welcome back' }),
      ).toBeInTheDocument();
    });
  });
});
