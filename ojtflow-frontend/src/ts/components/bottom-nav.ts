/* src/ts/components/bottom-nav.ts */
/**
 * @deprecated Mobile navigation is now provided by the shared sidebar drawer.
 * Kept as a no-op export to avoid breaking any legacy imports.
 */
export function initBottomNav(): void {
  document.querySelector('[data-js-bottom-nav]')?.remove();
}
