/**
 * UNISphere — shared API contracts.
 *
 * These contracts are transport-level types. Module-specific DTOs should be
 * added beside their corresponding domain types once the backend API contract
 * has been agreed.
 */

export interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data: T;
}

export interface ApiError {
  success: false;
  message: string;
  statusCode?: number;
  errors?: ApiFieldError[];
}

export interface ApiFieldError {
  field: string;
  message: string;
}

export interface PaginationMeta {
  currentPage: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface Paginated<T> {
  items: T[];
  pagination: PaginationMeta;
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  /** Optional bearer token supplied by the authentication integration. */
  accessToken?: string;
  /** Request payload. Objects are JSON-encoded automatically. */
  body?: BodyInit | Record<string, unknown> | unknown[] | null;
  /** Override the default request timeout in milliseconds. */
  timeoutMs?: number;
}

export interface ApiClientError extends Error {
  status: number;
  code?: string;
  fieldErrors: ApiFieldError[];
}
