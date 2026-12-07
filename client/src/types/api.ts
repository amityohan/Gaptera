import type { PublicMaterial } from './material';

export interface HealthResponse {
  status: string;
  service: string;
  environment: string;
  uptime: number;
  timestamp: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  hasPassword?: boolean;
  googleConnected?: boolean;
  emailVerified?: boolean;
  avatarUrl?: string | null;
  createdAt: string;
}

export interface AuthResponse {
  user: User;
}

export interface LogoutResponse {
  message: string;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface GoogleAttemptResponse {
  nonce: string;
  expiresInSeconds: number;
}

export interface GoogleAuthPayload {
  credential: string;
}

export interface GoogleLinkPayload {
  credential: string;
  currentPassword: string;
}

export interface ApiErrorPayload {
  error: string;
  fieldErrors?: Record<string, string>;
  code?: string;
  material?: PublicMaterial;
}
