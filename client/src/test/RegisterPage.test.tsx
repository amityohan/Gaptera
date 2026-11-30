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

describe('RegisterPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates required fields, email, password length, and confirmation mismatch', async () => {
    const user = userEvent.setup();
    const registerSpy = vi.spyOn(authService, 'register');

    render(
      <MemoryRouter initialEntries={['/register']}>
        <AuthProvider initialUser={null} skipInitialHydration>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'Create your account' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(screen.getByText('Name is required')).toBeInTheDocument();
    expect(screen.getByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    expect(
      screen.getByText('Password confirmation is required'),
    ).toBeInTheDocument();
    expect(registerSpy).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Full name'), 'Ada Lovelace');
    await user.type(screen.getByLabelText('Email'), 'ada@gaptera.dev');
    await user.type(screen.getByLabelText('Password'), 'short');
    await user.type(screen.getByLabelText('Confirm password'), 'different');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(
      screen.getByText('Password must be at least 8 characters'),
    ).toBeInTheDocument();
    expect(screen.getByText('Passwords do not match')).toBeInTheDocument();
    expect(registerSpy).not.toHaveBeenCalled();
  });

  it('toggles password visibility on both password fields and surfaces API error', async () => {
    const user = userEvent.setup();
    vi.spyOn(authService, 'register').mockRejectedValue(
      new ApiError('An account with this email already exists', 409),
    );

    render(
      <MemoryRouter initialEntries={['/register']}>
        <AuthProvider initialUser={null} skipInitialHydration>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    const passwordInput = screen.getByLabelText('Password');
    const confirmInput = screen.getByLabelText('Confirm password');
    expect(passwordInput).toHaveAttribute('type', 'password');
    expect(confirmInput).toHaveAttribute('type', 'password');

    await user.click(screen.getByRole('button', { name: 'Show password' }));
    await user.click(
      screen.getByRole('button', { name: 'Show confirm password' }),
    );
    expect(passwordInput).toHaveAttribute('type', 'text');
    expect(confirmInput).toHaveAttribute('type', 'text');

    await user.type(screen.getByLabelText('Full name'), 'Ada Lovelace');
    await user.type(screen.getByLabelText('Email'), 'ada@gaptera.dev');
    await user.type(passwordInput, 'Password123!');
    await user.type(confirmInput, 'Password123!');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'An account with this email already exists',
      );
    });
  });

  it('redirects to dashboard after successful registration', async () => {
    const user = userEvent.setup();
    vi.spyOn(authService, 'register').mockResolvedValue({ user: TEST_USER });

    render(
      <MemoryRouter initialEntries={['/register']}>
        <AuthProvider initialUser={null} skipInitialHydration>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText('Full name'), 'Ada Lovelace');
    await user.type(screen.getByLabelText('Email'), 'ada@gaptera.dev');
    await user.type(screen.getByLabelText('Password'), 'Password123!');
    await user.type(screen.getByLabelText('Confirm password'), 'Password123!');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: 'Welcome back, Ada' }),
      ).toBeInTheDocument();
    });
  });
});
