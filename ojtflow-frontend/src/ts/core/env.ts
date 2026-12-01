/**
 * Centralized frontend environment configuration.
 * This source package runs in mock mode by default. Set VITE_USE_MOCKS=false
 * only when a real backend has been configured.
 */
export const ENV = {
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, ''),
  useMocks: import.meta.env.VITE_USE_MOCKS !== 'false',
} as const;

export function assertApiConfiguration(): void {
  if (ENV.useMocks) return;
  if (!ENV.apiBaseUrl) {
    throw new Error(
      'VITE_API_BASE_URL must be configured when VITE_USE_MOCKS=false.',
    );
  }
}
