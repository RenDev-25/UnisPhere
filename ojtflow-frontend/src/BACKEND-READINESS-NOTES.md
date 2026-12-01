# UNISphere Frontend — Backend Readiness Notes

## Changes in this source update

- Removed the unused `renderStatusBadge` import from the student dashboard, which caused TS6133 when `noUnusedLocals` is enabled.
- Normalized the API base URL and added a clear configuration check.
- Added a centralized typed HTTP client at `ts/core/api-client.ts`.
- Expanded shared transport types in `ts/types/api.types.ts`.
- Made notification mock operations fail explicitly when mock mode is disabled, rather than continuing to write mock data to localStorage.

## Environment configuration

Development mock mode (default; no `.env` setting is required):

```env
VITE_USE_MOCKS=true
VITE_API_BASE_URL=http://localhost:3000/api
```

Backend mode (only after the backend is available; explicitly opt out of mock mode):

```env
VITE_USE_MOCKS=false
VITE_API_BASE_URL=http://localhost:3000/api
```

## Important limitations

This update prepares the frontend transport layer; it does not connect the existing domain services to real endpoints. The backend framework, endpoint paths, request/response DTOs, authentication/session strategy, upload handling, and authorization rules must be agreed with the backend implementation before those service methods can safely be converted.

The current local mock authentication and browser storage are for development/demo use only. They are not production authentication or authoritative data storage.

The API client supports JSON requests/responses, wrapped `{ success, data }` responses, structured API errors, optional bearer tokens, cookie credentials, and request timeouts. It does not store tokens or implement token refresh; those decisions depend on the selected backend security design.

## Next verification

From the project root on Windows:

```cmd
npm install
npx tsc --noEmit
npm run build
```

Do not set `VITE_USE_MOCKS=false` until the backend endpoints and service adapters have been implemented.
