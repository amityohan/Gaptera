import type { ApiErrorPayload, HealthResponse } from '../types/api';

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000/api';

export class ApiError extends Error {
  readonly status: number;
  readonly fieldErrors?: Record<string, string>;
  readonly isNetworkError: boolean;

  constructor(
    message: string,
    status: number,
    fieldErrors?: Record<string, string>,
    isNetworkError = false,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
    this.isNetworkError = isNetworkError;
  }
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiError('Unable to connect to the server', 0, undefined, true);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const rawText = typeof response.text === 'function' ? await response.text() : '';
  let parsed: unknown = undefined;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = undefined;
    }
  } else if (typeof response.json === 'function') {
    try {
      parsed = await response.json();
    } catch {
      parsed = undefined;
    }
  }

  if (!response.ok) {
    const errorBody =
      typeof parsed === 'object' && parsed !== null
        ? (parsed as Partial<ApiErrorPayload>)
        : {};
    throw new ApiError(
      errorBody.error ?? `Request failed with status ${response.status}`,
      response.status,
      errorBody.fieldErrors,
      false,
    );
  }

  return parsed as T;
}

export async function checkHealth(): Promise<HealthResponse> {
  return apiRequest<HealthResponse>('/health');
}
