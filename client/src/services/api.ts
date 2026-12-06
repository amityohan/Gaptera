import type { ApiErrorPayload, HealthResponse } from '../types/api';
import type { PublicMaterial } from '../types/material';

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000/api';

export interface ApiErrorDetails {
  code?: string;
  material?: PublicMaterial;
  requiresConfirmation?: boolean;
  editedCount?: number;
}

export class ApiError extends Error {
  readonly status: number;
  readonly fieldErrors?: Record<string, string>;
  readonly isNetworkError: boolean;
  readonly code?: string;
  readonly material?: PublicMaterial;
  readonly requiresConfirmation?: boolean;
  readonly editedCount?: number;

  constructor(
    message: string,
    status: number,
    fieldErrors?: Record<string, string>,
    isNetworkError = false,
    details?: ApiErrorDetails,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
    this.isNetworkError = isNetworkError;
    this.code = details?.code;
    this.material = details?.material;
    this.requiresConfirmation = details?.requiresConfirmation;
    this.editedCount = details?.editedCount;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringRecord(value: unknown): value is Record<string, string> {
  if (!isRecord(value)) {
    return false;
  }
  return Object.values(value).every((entry) => typeof entry === 'string');
}

function isPublicMaterial(value: unknown): value is PublicMaterial {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.id === 'string' &&
    typeof value.originalFileName === 'string' &&
    typeof value.status === 'string'
  );
}

async function parseResponseBodySafely(response: Response): Promise<unknown> {
  const rawText =
    typeof response.text === 'function' ? await response.text() : '';
  if (rawText) {
    try {
      return JSON.parse(rawText);
    } catch {
      return undefined;
    }
  }

  if (typeof response.json === 'function') {
    try {
      return await response.json();
    } catch {
      return undefined;
    }
  }

  return undefined;
}

/**
 * Builds a structured ApiError from a non-OK Response without crashing on
 * empty, non-JSON, or malformed response bodies.
 */
export async function createApiErrorFromResponse(
  response: Response,
): Promise<ApiError> {
  const parsed = await parseResponseBodySafely(response);
  const errorBody: Partial<ApiErrorPayload> = isRecord(parsed)
    ? (parsed as Partial<ApiErrorPayload>)
    : {};

  const message =
    typeof errorBody.error === 'string' && errorBody.error.trim().length > 0
      ? errorBody.error
      : `Request failed with status ${response.status}`;

  const fieldErrors = isStringRecord(errorBody.fieldErrors)
    ? errorBody.fieldErrors
    : undefined;

  const code =
    typeof errorBody.code === 'string' && errorBody.code.trim().length > 0
      ? errorBody.code
      : undefined;

  const material = isPublicMaterial(errorBody.material)
    ? errorBody.material
    : undefined;

  const rawBodyRecord = isRecord(parsed) ? parsed : {};
  const requiresConfirmation =
    typeof rawBodyRecord.requiresConfirmation === 'boolean'
      ? rawBodyRecord.requiresConfirmation
      : undefined;
  const editedCount =
    typeof rawBodyRecord.editedCount === 'number'
      ? rawBodyRecord.editedCount
      : undefined;

  return new ApiError(message, response.status, fieldErrors, false, {
    ...(code !== undefined ? { code } : {}),
    ...(material !== undefined ? { material } : {}),
    ...(requiresConfirmation !== undefined ? { requiresConfirmation } : {}),
    ...(editedCount !== undefined ? { editedCount } : {}),
  });
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  const isFormDataBody =
    typeof FormData !== 'undefined' && init.body instanceof FormData;

  if (
    init.body !== undefined &&
    !isFormDataBody &&
    !headers.has('Content-Type')
  ) {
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

  if (!response.ok) {
    throw await createApiErrorFromResponse(response);
  }

  const parsed = await parseResponseBodySafely(response);
  return parsed as T;
}

export async function checkHealth(): Promise<HealthResponse> {
  return apiRequest<HealthResponse>('/health');
}
