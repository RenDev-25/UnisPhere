# UniSphere — OJT Placement and Verification System

UniSphere is a web-based On-the-Job Training (OJT) placement and verification system for Batangas State University. It brings students, OJT coordinators, and company supervisors into one frontend application so that company opportunities, applications, eligibility requirements, and deployment information can be viewed and managed through role-specific portals.

> **Repository scope:** This archive contains the UniSphere/OJTFlow frontend. It does not contain a complete backend server. The frontend can run in local mock mode, and it includes preliminary API-aware service branches and a shared HTTP client for future backend integration.

## Contents

- [Main portals and features](#main-portals-and-features)
- [Technology stack](#technology-stack)
- [Repository structure](#repository-structure)
- [Requirements](#requirements)
- [Run the application locally](#run-the-application-locally)
- [Environment configuration](#environment-configuration)
- [Mock data and browser storage](#mock-data-and-browser-storage)
- [Backend integration status](#backend-integration-status)
- [Build and deployment](#build-and-deployment)
- [Current feature boundaries](#current-feature-boundaries)
- [Development conventions](#development-conventions)

## Main portals and features

The application uses separate portals according to the user's role.

### Student Portal

Students can:

- Register for a student account and sign in.
- View the student dashboard and OJT-related status information.
- Browse Host Training Establishments (HTEs) and view company details.
- Submit applications to available companies and monitor application statuses.
- Review the OJT requirements checklist.
- View assigned deployment information when it is available.

### OJT Coordinator Portal

OJT coordinators can:

- View the coordinator dashboard and high-level student/application information.
- Browse company and HTE records.
- View student records and student details.
- Review eligibility and requirement statuses and record verification decisions or remarks.
- Review and manage OJT applications.
- Review deployment requests, confirm deployments, and manage deployment records.

### Company Supervisor Portal

Company supervisors can:

- Sign in to a supervisor account.
- View the supervisor dashboard.
- Review student applications and record application decisions.
- View accepted students and assigned interns.
- Create, update, and publish the company's profile through the available company-profile workflow.

### Shared interface features

The frontend also contains shared navigation, responsive sidebar/mobile navigation, modals, form validation, dropdowns, notifications, status badges, filters, pagination, KPI cards, and chart components. A page-context OJT assistant provides predefined prompts and responses for supported pages.

## Technology stack

| Area | Technology |
|---|---|
| Markup | HTML5, using multiple HTML page entry points |
| Application logic | TypeScript with strict compiler settings |
| Styling | Plain CSS3, organized into base, component, layout, and page styles |
| Development server and bundler | Vite 5 |
| Charts | Chart.js 4 |
| Runtime and package manager | Node.js 22 and npm (Node.js 22 is used by the GitHub Actions workflow) |
| Typography and icons | Inter and Material Symbols loaded from Google Fonts |

The frontend intentionally does not use React, Vue, Angular, Bootstrap, Tailwind CSS, or another UI framework. It is structured as a multi-page application: Vite discovers the HTML pages under `src/` and builds them as separate entry points.

## Repository structure

```text
UnisPhere-main/
├── .github/
│   └── workflows/
│       └── deploy.yml              # GitHub Pages build and deployment workflow
├── README.md                       # Repository overview and setup guide
├── ojtflow-frontend/
│   ├── .env.development            # Local development configuration
│   ├── .env.example                # Example environment variables
│   ├── .env.production             # Production-mode environment configuration
│   ├── package.json                # Frontend scripts and dependencies
│   ├── package-lock.json
│   ├── vite.config.ts               # Multi-page Vite configuration
│   ├── tsconfig.json                # Strict TypeScript configuration
│   ├── public/
│   │   └── assets/images/           # Public image assets and logo
│   └── src/
│       ├── index.html               # Public landing page
│       ├── pages/                   # Student, coordinator, and supervisor HTML pages
│       ├── styles/
│       │   ├── base/                # Reset, tokens, typography, utilities
│       │   ├── components/          # Reusable UI component styles
│       │   ├── layout/              # Shell, sidebar, topbar, mobile navigation
│       │   └── pages/               # Page-specific styles
│       └── ts/
│           ├── charts/              # Chart.js setup, themes, and chart types
│           ├── components/          # Shared UI behavior and components
│           ├── core/                # API client, app shell, environment, session, routing
│           ├── mocks/                # Local demo data and assistant responses
│           ├── pages/                # Page-specific TypeScript entry points
│           ├── services/             # Domain operations and mock/API branches
│           ├── types/                # Shared TypeScript data contracts
│           └── utils/                # DOM, formatting, storage, and validation helpers
└── src-backup.zip                   # Source backup included in the supplied archive
```

The frontend's own `README.md` is also located at `ojtflow-frontend/README.md`. The repository-level README is intended to give an overview of the whole archive.

## Requirements

- Node.js 22 (recommended to match the CI workflow).
- npm, installed with Node.js.
- A modern browser with JavaScript, `localStorage`, and IndexedDB support.

## Run the application locally

Run the commands from the frontend directory, not from the repository root:

```bash
cd ojtflow-frontend
npm ci
npm run dev
```

Vite starts on the configured local address:

```text
http://localhost:5173
```

The development server is configured to open `/index.html`, which is the public landing page. The environment currently defaults to mock mode for local development.

### Available npm scripts

Run these from `ojtflow-frontend/`:

| Command | Purpose |
|---|---|
| `npm run dev` | Start the Vite development server on `localhost:5173`. |
| `npm run typecheck` | Run the TypeScript compiler without emitting files. |
| `npm run build` | Run the TypeScript check and create the production build in `dist/`. |
| `npm run preview` | Preview the generated production build locally. |

There is no `test` script defined in the current frontend `package.json`.

## Environment configuration

Vite reads the frontend environment files from `ojtflow-frontend/` because `vite.config.ts` sets that directory as `envDir`.

The available variables are:

| Variable | Purpose |
|---|---|
| `VITE_USE_MOCKS` | Set to `true` to use browser-based mock data. Set to `false` to select the API-aware service branches. |
| `VITE_API_BASE_URL` | Base URL used by the centralized HTTP client when mock mode is disabled. |

Current example values:

```env
VITE_API_BASE_URL=http://localhost:3000/api
VITE_USE_MOCKS=true
```

The supplied `.env.development` and `.env.example` use these local mock-mode values.

**Production configuration warning:** The supplied `.env.production` currently sets `VITE_USE_MOCKS=false` while its API URL is still `http://localhost:3000/api`. A production build uses production-mode environment values. Before building or deploying, either configure a reachable backend API URL that matches the implemented frontend contract, or keep mock mode enabled for a mock-only demonstration. A visitor's browser interprets `localhost` as that visitor's own computer, not the deployment server.

All variables prefixed with `VITE_` are exposed to frontend code and can be included in the browser bundle. Do not put passwords, private API keys, database credentials, or other secrets in these variables.

## Mock data and browser storage

Mock mode is intended for local development, interface demonstration, and workflow testing. The current frontend stores demo information in the browser rather than in a shared server database.

- Student and supervisor mock accounts are stored in `localStorage`.
- The current session is stored in `localStorage` when “remember me” is selected, or `sessionStorage` otherwise.
- Mock company records use IndexedDB (database: `ojtflow-local`, object store: `companies`).
- Other mock domain records, including applications, requirements, eligibility information, deployments, and notifications, use browser storage through their service implementations.
- Mock account information and published demonstration company details are documented in `ojtflow-frontend/src/MOCK-DATA-CREDENTIALS.md`.

The demonstration accounts and their passwords are fictional and must not be treated as production credentials. Mock records are browser-specific; they are not shared across devices or different users. Clearing the browser's site data can remove locally stored records.

## Backend integration status

The frontend contains a centralized HTTP client at `src/ts/core/api-client.ts`. It uses the browser `fetch` API and provides JSON request handling, optional bearer-token headers, cookie credentials, request timeouts, response-envelope handling, and structured API errors. Domain services also contain conditional API-aware code paths for areas such as authentication, companies, students, applications, deployments, requirements, eligibility, notifications, and dashboard data.

However, the repository's `src/BACKEND-READINESS-NOTES.md` explicitly treats this work as backend preparation and states that the backend framework, final endpoint paths, request/response data-transfer objects, authentication and session strategy, upload handling, and authorization rules must be agreed with the backend implementation before the integration is considered ready. The presence of API calls in the frontend does not by itself confirm that a deployed backend implements the same contract.

Before setting `VITE_USE_MOCKS=false`, the frontend and backend teams should:

1. Confirm the backend base URL and all endpoint paths used by the service layer.
2. Agree on request bodies, response shapes, pagination, status values, and error responses.
3. Confirm login, logout, session persistence, bearer-token handling, cookie/CORS settings, and authorization rules for each role.
4. Implement and verify any upload or document-handling workflow that the project requires.
5. Test each student, coordinator, and supervisor workflow against the real backend, including success and failure cases.

The API client does not persist tokens or implement token refresh. Those behaviors must follow the final backend security design. Do not switch production or shared environments to API mode until end-to-end verification has been completed.

## Build and deployment

The GitHub Actions workflow at `.github/workflows/deploy.yml` runs when code is pushed to `main` or when the workflow is manually started. It:

1. Checks out the repository.
2. Sets up Node.js 22.
3. Runs `npm ci` inside `ojtflow-frontend/`.
4. Runs `npm run build`.
5. Uploads `ojtflow-frontend/dist` and deploys it to GitHub Pages.

To enable the workflow, configure the repository's GitHub Pages deployment source to use **GitHub Actions**.

The current Vite configuration sets `base: '/'`. This is appropriate for a site hosted at the domain root. If the application is hosted under a repository subpath, update the Vite base path and review the absolute page and asset URLs before deployment.

## Current feature boundaries

The following distinctions are important when evaluating the current frontend:

- The page-context OJT assistant uses predefined prompts and local response data in `src/ts/mocks/chatbot.mock.ts`; it is not connected to a live external AI model or chatbot API.
- The current requirements workflow describes physical documents verified by the OJT Coordinator; a digital document-upload feature is not included in the current frontend specification.
- The current assistant guidance states that daily time-record and OJT-hour logging are not included in the frontend. Deployment information can be displayed, but this should not be mistaken for a complete attendance/timekeeping module.
- Browser mock data is for demonstration and testing. It is not authoritative institutional data and should not be used as the production system of record.

## Development conventions

- Keep the existing folder organization and multi-page approach.
- Do not introduce React, Vue, Angular, Bootstrap, Tailwind CSS, or another UI framework; the current architecture uses HTML, TypeScript, and CSS directly.
- Keep shared behavior in the existing `components/`, `core/`, `services/`, `types/`, and `utils/` areas instead of duplicating it across pages.
- Follow the strict TypeScript settings in `tsconfig.json`, including unused-local and unused-parameter checks.
- The frontend README and backend readiness notes are useful references when changing the application. Review them before changing architecture or enabling backend mode.

---

**Application:** UniSphere — OJT Placement and Verification System  
**Frontend package:** `ojtflow-frontend`  
**Deployment workflow:** GitHub Actions → GitHub Pages
