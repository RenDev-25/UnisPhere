# OJTFlow Mock Accounts and Published Companies

This source package defaults to local mock mode and seeds fictional demonstration accounts as soon as the Student or Supervisor login page opens. Login also waits for account initialization before checking credentials.

## Student accounts

- Number of accounts: 50
- Email format: `firstname.lastname@students.ojtflow.test`
- Password for all seeded student accounts: `Student@2026`
- Student numbers: `24-01001` through `24-01050`
- Programs: BS Information Technology and BS Computer Science

## Supervisor accounts

- Number of accounts: 5
- Email format: `firstname.lastname@partners.ojtflow.test`
- Password for all seeded supervisor accounts: `Supervisor@2026`

| Supervisor | Login email | Published company |
|---|---|---|
| Maraine Alonzo | maraine.alonzo@partners.ojtflow.test | Northvale Digital Works |
| Dario Benitez | dario.benitez@partners.ojtflow.test | Brightpath Systems Lab |
| Celestine Cabrera | celestine.cabrera@partners.ojtflow.test | Crestline Network Services |
| Renzo Dela Peña | renzo.delapena@partners.ojtflow.test | Evergrove Data Collective |
| Teresita Esguerra | teresita.esguerra@partners.ojtflow.test | Fieldstone Creative Technology |


## Notes

- These records are fictional and intended only for local demonstration/testing.
- Seeded passwords are shared demo passwords, not suitable for production.
- Student and supervisor passwords are stored using the application's existing PBKDF2-SHA-256 password hashing flow.
- Seed logic repairs/recreates the built-in demo accounts with the published demo credentials on each app initialization, while preserving unrelated registered accounts.
- Company profiles are inserted into the existing IndexedDB company store, are already marked as published and active, and are linked to their respective supervisor IDs.
- Student and supervisor accounts persist in localStorage; published companies persist in IndexedDB. If site data is cleared, the records are recreated when the login page is opened.

## Running the updated source

- Replace the existing project `src` folder with this updated `src` folder.
- Restart the Vite development server, then open the Student or Supervisor login page.
- Mock mode is enabled by default. Set `VITE_USE_MOCKS=false` only after a working backend has been connected.
