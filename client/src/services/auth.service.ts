import type {
  AuthResponse,
  GoogleAttemptResponse,
  GoogleAuthPayload,
  GoogleLinkPayload,
  LoginPayload,
  LogoutResponse,
  RegisterPayload,
} from '../types/api';
import { apiRequest } from './api';

export function register(payload: RegisterPayload): Promise<AuthResponse> {
  return apiRequest<AuthResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function login(payload: LoginPayload): Promise<AuthResponse> {
  return apiRequest<AuthResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function createGoogleAuthAttempt(): Promise<GoogleAttemptResponse> {
  return apiRequest<GoogleAttemptResponse>('/auth/google/attempt', {
    method: 'POST',
  });
}

export function authenticateWithGoogle(
  payload: GoogleAuthPayload,
): Promise<AuthResponse> {
  return apiRequest<AuthResponse>('/auth/google', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function createGoogleLinkAttempt(): Promise<GoogleAttemptResponse> {
  return apiRequest<GoogleAttemptResponse>('/auth/google/link/attempt', {
    method: 'POST',
  });
}

export function linkGoogleAccount(
  payload: GoogleLinkPayload,
): Promise<AuthResponse> {
  return apiRequest<AuthResponse>('/auth/google/link', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function logout(): Promise<LogoutResponse> {
  return apiRequest<LogoutResponse>('/auth/logout', {
    method: 'POST',
  });
}

export function fetchCurrentUser(): Promise<AuthResponse> {
  return apiRequest<AuthResponse>('/auth/me');
}
