import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GoogleSignInButton } from '../components/auth/GoogleSignInButton';
import * as authService from '../services/auth.service';

describe('GoogleSignInButton', () => {
  const originalGoogle = window.google;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    window.google = originalGoogle;
  });

  it('renders nothing when no Google Client ID is configured', () => {
    const { container } = render(
      <GoogleSignInButton
        clientIdOverride=""
        onCredential={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('fetches a server nonce, initializes Google Identity Services with that nonce, and forwards credentials once', async () => {
    let capturedCallback: ((resp: { credential?: string }) => void) | null = null;
    const initSpy = vi.fn((config: { nonce?: string; callback: (resp: { credential?: string }) => void }) => {
      capturedCallback = config.callback;
    });
    const renderSpy = vi.fn((el: HTMLElement) => {
      el.innerHTML = '<button type="button">Continue with Google</button>';
    });

    window.google = {
      accounts: {
        id: {
          initialize: initSpy,
          renderButton: renderSpy,
        },
      },
    };

    vi.spyOn(authService, 'createGoogleAuthAttempt').mockResolvedValue({
      nonce: 'server-issued-nonce-123',
      expiresInSeconds: 300,
    });

    const onCredential = vi.fn().mockResolvedValue(undefined);
    render(
      <GoogleSignInButton
        clientIdOverride="test-client-id.apps.googleusercontent.com"
        onCredential={onCredential}
      />,
    );

    await waitFor(() => {
      expect(initSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          client_id: 'test-client-id.apps.googleusercontent.com',
          nonce: 'server-issued-nonce-123',
          ux_mode: 'popup',
        }),
      );
    });

    expect(renderSpy).toHaveBeenCalledOnce();
    expect(capturedCallback).toBeTypeOf('function');

    await capturedCallback!({ credential: 'mock-id-token-xyz' });
    expect(onCredential).toHaveBeenCalledWith('mock-id-token-xyz');
  });

  it('shows a graceful fallback notice when the backend reports Google Sign-In is unavailable', async () => {
    vi.spyOn(authService, 'createGoogleAuthAttempt').mockRejectedValue(
      new Error('Service unavailable'),
    );
    window.google = {
      accounts: {
        id: {
          initialize: vi.fn(),
          renderButton: vi.fn(),
        },
      },
    };

    render(
      <GoogleSignInButton
        clientIdOverride="test-client-id.apps.googleusercontent.com"
        onCredential={vi.fn()}
      />,
    );

    expect(
      await screen.findByText(/Google Sign-In is currently unavailable/i),
    ).toBeInTheDocument();
  });
});
