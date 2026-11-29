/**
 * UNISphere centralized HTTP client.
 *
 * This is the single transport layer for future backend-connected services.
 * It intentionally does not invent endpoint paths, persist tokens, or assume
 * a refresh-token strategy. Those must follow the selected backend contract.
 */
import { ENV, assertApiConfiguration } from './env';
import type {
  ApiClientError,
  ApiError,
  ApiRequestOptions,
  ApiResponse,
} from '../types/api.types';

function createClientError(
  message: string,
  status: number,
  code?: string,
  fieldErrors: ApiClientError['fieldErrors'] = [],
): ApiClientError {
  const error = new Error(message) as ApiClientError;
  error.name = 'ApiClientError';
  error.status = status;
  error.code = code;
  error.fieldErrors = fieldErrors;
  return error;
}

async function readPayload(response: Response): Promise<unknown> {
  if (response.status === 204) return null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }
  const text = await response.text();
  return text || null;
}

function isApiError(value: unknown): value is ApiError {
  return Boolean(
    value &&
    typeof value === 'object' &&
    (value as { success?: unknown }).success === false &&
    typeof (value as { message?: unknown }).message === 'string',
  );
}

function normalizePath(path: string): string {
  if (!path.trim()) throw new Error('An API request path is required.');
  if (/^https?:\/\//i.test(path)) {
    throw new Error('Pass a relative API path, not a full URL.');
  }
  return path.replace(/^\/+/, '');
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  assertApiConfiguration();

  if (ENV.useMocks) {
    throw new Error('API requests are disabled while VITE_USE_MOCKS=true.');
  }

  const {
    accessToken,
    body,
    timeoutMs = 30000,
    headers: suppliedHeaders,
    signal: suppliedSignal,
    ...requestOptions
  } = options;

  const headers = new Headers(suppliedHeaders);
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');

  let requestBody: BodyInit | null | undefined;
  if (
    body !== undefined &&
    body !== null &&
    typeof body === 'object' &&
    !(body instanceof Blob) &&
    !(body instanceof FormData) &&
    !(body instanceof URLSearchParams) &&
    !(body instanceof ArrayBuffer) &&
    !ArrayBuffer.isView(body)
  ) {
    headers.set('Content-Type', 'application/json');
    requestBody = JSON.stringify(body);
  } else {
    requestBody = body as BodyInit | null | undefined;
  }

  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  const abortFromCaller = () => controller.abort();
  suppliedSignal?.addEventListener('abort', abortFromCaller, { once: true });

  try {
    const response = await fetch(
      `${ENV.apiBaseUrl}/${normalizePath(path)}`,
      {
        ...requestOptions,
        method: requestOptions.method || (requestBody === undefined ? 'GET' : 'POST'),
        headers,
        body: requestBody,
        credentials: requestOptions.credentials || 'include',
        signal: controller.signal,
      },
    );

    const payload = await readPayload(response);
    if (!response.ok) {
      if (isApiError(payload)) {
        throw createClientError(
          payload.message,
          response.status,
          String(payload.statusCode ?? response.status),
          payload.errors || [],
        );
      }
      const message =
        payload && typeof payload === 'object' &&
        typeof (payload as { message?: unknown }).message === 'string'
          ? String((payload as { message: string }).message)
          : `API request failed with status ${response.status}.`;
      throw createClientError(message, response.status);
    }

    if (
      payload &&
      typeof payload === 'object' &&
      'success' in payload &&
      'data' in payload
    ) {
      const wrapped = payload as ApiResponse<T>;
      if (wrapped.success === false) {
        throw createClientError(wrapped.message || 'The API request failed.', response.status);
      }
      return wrapped.data;
    }

    return payload as T;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw createClientError('The API request timed out or was cancelled.', 0, 'REQUEST_ABORTED');
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
    suppliedSignal?.removeEventListener('abort', abortFromCaller);
  }
}

export const api = {
  get: <T>(path: string, options: Omit<ApiRequestOptions, 'method' | 'body'> = {}) =>
    apiRequest<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: ApiRequestOptions['body'], options: Omit<ApiRequestOptions, 'method' | 'body'> = {}) =>
    apiRequest<T>(path, { ...options, method: 'POST', body }),
  put: <T>(path: string, body?: ApiRequestOptions['body'], options: Omit<ApiRequestOptions, 'method' | 'body'> = {}) =>
    apiRequest<T>(path, { ...options, method: 'PUT', body }),
  patch: <T>(path: string, body?: ApiRequestOptions['body'], options: Omit<ApiRequestOptions, 'method' | 'body'> = {}) =>
    apiRequest<T>(path, { ...options, method: 'PATCH', body }),
  delete: <T>(path: string, options: Omit<ApiRequestOptions, 'method' | 'body'> = {}) =>
    apiRequest<T>(path, { ...options, method: 'DELETE' }),
};
