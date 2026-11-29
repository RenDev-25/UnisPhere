# OJTFlow (UNISphere) Backend Architecture

## 1. Approved Technology Stack
- **Runtime:** Node.js LTS (`>=26`)
- **Framework / Language:** NestJS + TypeScript (`strict` mode)
- **Database / Hosting:** PostgreSQL / Neon (separate dev, test, prod branches)
- **ORM:** Prisma (migrations only; no raw DDL outside Prisma migrations)
- **API / Docs:** REST + Swagger/OpenAPI (`@nestjs/swagger` at `/api/docs`, disabled in production)
- **Auth & Security:** Passport.js + JWT, Argon2id (`argon2`), Helmet, CORS allowlist, `@nestjs/throttler`, `class-validator`
- **File Storage:** Multer (memory storage) + Cloudinary / S3-compatible private object storage
- **Email:** Nodemailer (optional)
- **Testing & Deployment:** Jest, Supertest, Postman, Git/GitHub, Render Web Service (**No Docker**)

## 2. Architectural Rules
1. No Docker or containerization files.
2. No direct Express-specific dependencies outside NestJS platform adapters (`@nestjs/platform-express`).
3. Controllers remain thin; all business rules, authorization scope checks, and transactions live in services.
4. Shared utilities live in `src/common` and must never import feature modules.
5. Global prefix: `/api/v1`.

## 3. Module Ownership
- `AuthModule`: Login, logout, session hydration (`/auth/me`), password change, JWT & Argon2id
- `UsersModule`: Base user lookup, activation/deactivation, `tokenVersion` revocation
- `StudentsModule`: Student registration, self-profile (`/students/me`), coordinator student directory, program reference data
- `SupervisorsModule`: Coordinator-managed supervisor provisioning and company scoping
- `CoordinatorsModule`: Coordinator profile/scope support
- `CompaniesModule`: Coordinator company CRUD, student company browse, supervisor profile/publish, concurrency-safe `SlotsService`
- `RequirementsModule`: 8-item requirement checklist (`REQ-001`..`REQ-008`), student file upload, coordinator verification
- `EligibilityModule`: Completion percentage calculation and coordinator eligibility decisions/remarks
- `ApplicationsModule`: Multi-company PDF resume applications, supervisor decisions, student offer acceptance, immutable history
- `DeploymentsModule`: Coordinator deployment confirmation (`startDate`/`endDate`), undeployment, student/supervisor views
- `NotificationsModule`: Idempotent in-app notifications (`eventKey`) and read tracking
- `AnalyticsModule`: Student, Supervisor, and Coordinator dashboard KPIs and monthly series
- `StorageModule`: Private object storage adapter (resumes, requirements, company logos)
- `MailModule`: Optional SMTP email adapter
- `HealthModule`: `/health/live` and `/health/ready`
- `AssistantModule`: Optional AI assistant adapter (disabled by default)

## 4. Open Policy Decisions (Part XVII)
- `O-01`: JWT delivery via `httpOnly` cookie (`access_token`) + `Origin` check; no refresh tokens
- `O-02`: Student self-registration disabled by default via `STUDENT_REGISTRATION_ENABLED=false`
- `O-03`: Supervisor accounts provisioned only by coordinator (`mustChangePassword=true`)
- `O-04`: Coordinator scope global by default with college scope hook
- `O-05`: Company slot reserved at supervisor acceptance; released on cancel or undeploy
- `O-06`: At most one active (`DEPLOYED`) deployment per student enforced by partial unique index
- `O-07`: No automatic eligibility gate on applying/deploying unless `APPLICATION_REQUIRES_ELIGIBILITY=true`
- `O-08`: `slotsOpen` input maps to `Company.totalSlots`
- `O-09`: Private object storage for resumes/requirements; no automatic file deletion
- `O-10`: In-app notifications enabled; SMTP optional
- `O-11`: Coordinator cannot override supervisor decision by default (`PENDING -> UNDER_REVIEW` only)
- `O-12`: Student cancel acts as offer decline; re-applying after cancel reuses/updates cancelled record
- `O-13` to `O-20`: Institutional reference data, product naming (`OJTFlow` / `UNISphere`), company soft-delete when history exists, 5 MB requirement file limit, independent resume vs `REQ-004`, `accumulatedOjtHours` defaults to `0`, assistant disabled by default, server-side PDF generation excluded.
