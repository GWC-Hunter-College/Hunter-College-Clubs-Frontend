# Overview: Architecture + Deployment

This doc explains how the frontend is structured and how staging deploys.

## Architecture

### Routing
Routes are defined in `src/App.tsx` using `react-router-dom`.
Pages live in `src/pages/` and should be route-focused: fetch data, wire handlers, assemble layout.

### UI framework
The app uses Mantine for layout and components.
Reusable UI elements live in `src/components/`.

### Auth flow (OIDC / Cognito)
Auth is handled via `react-oidc-context`.

- Provider setup: `src/main.tsx`
- Config validation: `src/config.ts`
- Convenience hook: `src/types/auth.ts` (`useAuthInfo`)

Usage pattern:
- `useAuthInfo()` says whether the visitor is signed in, and signs them in or out
- `useApi()` adds the access token to the calls that need it

Notes:
- `VITE_COGNITO_REDIRECT_URI` must match Cognito settings.
- `VITE_COGNITO_ISSUER` must match your user pool issuer.

### API calls
Every call goes through `src/api/`, and pages read with the hooks in `src/hooks/`. See
[api.md](api.md).

### State management
Shared shell state (mobile header mode, active-nav override, tab bar visibility) is handled via
context in `src/components/shell/` — see `docs/components.md`. Most other state stays local to
pages via `useState` and `useEffect`, or lives in `src/hooks/` for data fetched from the API.

### Demo data
`public/data/` holds JSON that only [design mode](design-mode.md) reads.

## Deployment (Staging)

### Workflow location
Staging deploy is defined in `.github/workflows/staging.yml` and runs on pushes to the `staging` branch.

High-level steps:
1. Install dependencies
2. Build the Vite app
3. Sync `dist/` to S3
4. Invalidate CloudFront

### Required GitHub configuration
The workflow expects the following.

Secrets:
- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `VITE_COGNITO_CLIENT_ID`

Variables:
- `VITE_COGNITO_DOMAIN`
- `VITE_COGNITO_REDIRECT_URI`
- `VITE_COGNITO_ISSUER`
- `VITE_API_BASE_URL` (the staging backend, such as `https://api.example.com`)
- `AWS_S3_BUCKET_DESTINATION_STAGING` (example: `s3://your-bucket-name`)
- `AWS_CF_DIST_ID_STAGING` (CloudFront distribution id)

### Manual checks after deploy
- Confirm the CloudFront invalidation completes.
- Open the staging site and verify:
  - `/clubs` loads
  - a club detail page loads
  - login works (redirect URI matches)
  - join and leave actions work when signed in

### Common pitfalls
- Redirect URI mismatch in Cognito
- Missing `VITE_` env vars during build
- CORS issues from the API
- CloudFront caching an old SPA entrypoint
