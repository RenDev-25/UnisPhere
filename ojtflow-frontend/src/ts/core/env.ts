/**
 * Centralized frontend environment configuration.
 * Mock mode is enabled only when VITE_USE_MOCKS is explicitly "true".
 */
export const ENV = {
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, ''),
  useMocks: import.meta.env.VITE_USE_MOCKS === 'true',
} as const;

export function assertApiConfiguration(): void {
  if (ENV.useMocks) return;
  if (!ENV.apiBaseUrl) {
    throw new Error(
      'VITE_API_BASE_URL must be configured when VITE_USE_MOCKS=false.',
    );
  }
}
