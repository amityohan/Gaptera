import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { AuthProvider } from '../context/AuthContext';
import { ApiError } from '../services/api';
import * as authService from '../services/auth.service';
import type { User } from '../types/api';

const TEST_USER: User = {
  id: 'user-1',
  name: 'Ada Lovelace',
  email: 'ada@gaptera.dev',
  createdAt: '2026-11-29T00:00:00.000Z',
};

describe('LoginPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders email and password fields and toggles password visibility', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider initialUser={null} skipInitialHydration>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'Welcome back' }),
    ).toBeInTheDocument();

    const emailInput = screen.getByLabelText('Email');
    const passwordInput = screen.getByLabelText('Password');
    expect(emailInput).toHaveAttribute('autocomplete', 'email');
    expect(passwordInput).toHaveAttribute('autocomplete', 'current-password');
    expect(passwordInput).toHaveAttribute('type', 'password');

    const toggleBtn = screen.getByRole('button', { name: 'Show password' });
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');

    await user.click(toggleBtn);
    expect(passwordInput).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('validates required fields and email format before submitting', async () => {
    const user = userEvent.setup();
    const loginSpy = vi.spyOn(authService, 'login');

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider initialUser={null} skipInitialHydration>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    expect(loginSpy).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Email'), 'invalid-email');
    await user.type(screen.getByLabelText('Password'), 'Password123!');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(screen.getByText('Enter a valid email address')).toBeInTheDocument();
    expect(loginSpy).not.toHaveBeenCalled();
  });

  it('shows loading state while submitting and displays API error on failure', async () => {
    const user = userEvent.setup();
    let rejectLogin!: (error: unknown) => void;
    vi.spyOn(authService, 'login').mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectLogin = reject;
        }),
    );

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider initialUser={null} skipInitialHydration>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText('Email'), 'ada@gaptera.dev');
    await user.type(screen.getByLabelText('Password'), 'WrongPass1!');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    const submitBtn = screen.getByRole('button', { name: 'Signing in...' });
    expect(submitBtn).toBeDisabled();

    rejectLogin(new ApiError('Invalid email or password', 401));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Invalid email or password',
      );
    });
    expect(screen.getByRole('button', { name: 'Sign in' })).not.toBeDisabled();
  });

  it('redirects to originally requested protected route after successful login', async () => {
    const user = userEvent.setup();
    vi.spyOn(authService, 'login').mockResolvedValue({ user: TEST_USER });

    render(
      <MemoryRouter initialEntries={['/materials']}>
        <AuthProvider initialUser={null} skipInitialHydration>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    // Unauthenticated user is redirected to /login first
    expect(
      screen.getByRole('heading', { level: 1, name: 'Welcome back' }),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText('Email'), 'ada@gaptera.dev');
    await user.type(screen.getByLabelText('Password'), 'Password123!');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: 'My Materials' }),
      ).toBeInTheDocument();
    });
  });
});
