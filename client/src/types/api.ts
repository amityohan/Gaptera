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

export interface ApiErrorPayload {
  error: string;
  fieldErrors?: Record<string, string>;
  code?: string;
  material?: PublicMaterial;
}
