# OJTFlow Mock Accounts and Published Companies

This source package seeds fictional demonstration accounts automatically when a user logs in with the Student, Supervisor, or Coordinator portal while mock mode is enabled.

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
- Seed logic adds only missing demo accounts and does not overwrite existing registered accounts.
- Company profiles are inserted into the existing IndexedDB company store, are already marked as published and active, and are linked to their respective supervisor IDs.
- The app continues to use its existing local browser storage. Clearing site data will remove the locally stored records; the seed data will be recreated on the next login/page data load.
