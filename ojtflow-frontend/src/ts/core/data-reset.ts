/**
 * Retired demo-data cleanup hook.
 *
 * Account records are now user-owned data and must never be removed by an
 * application startup hook. Database-specific migrations belong to the
 * owning service (for example, company.service.ts).
 */
export function clearRetiredOperationalData(): void {
  // Intentionally empty: preserve registered student and supervisor accounts.
}
