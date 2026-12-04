# Deploy SCTC frontend on Render and API on Vercel

This repository is prepared for a Render static frontend and a Vercel Express API. Keep both projects connected to the same Git repository.

## Render frontend

The root `render.yaml` defines a static site using `client` as its root directory. Connect the repository to Render as a Blueprint and set `VITE_API_BASE_URL` to the full Vercel API origin, for example `https://sctc-api.vercel.app` (no trailing slash). This value is embedded at build time, so redeploy the static site after changing it. The static-site rewrite keeps the hash-routed React app available at all paths.

## Vercel API

Create a Vercel project from this repository and set its Root Directory to `server`. Vercel detects the Express app exported from `src/app.js`. `server/vercel.json` runs `npm run prisma:generate` during the build.

Configure the API environment variables in Vercel for Production:

- `DATABASE_URL`: Neon pooled connection string for application traffic.
- `DIRECT_URL`: Neon direct connection string for migration commands.
- `CLIENT_URL`: exact public Render frontend origin, including `https://` and no trailing slash.
- `NODE_ENV=production` and `COOKIE_SAME_SITE=none`.
- `RESEND_API_KEY`, `EMAIL_FROM`, `OTP_PEPPER`, `MFA_ENCRYPTION_KEY`, and `RATE_LIMIT_PEPPER`.
- `PROPRIETOR_SETUP_TOKEN` if the first-proprietor setup route is still needed; `OPS_ALERT_WEBHOOK_URL` is optional.

Use the same Neon database intended for this deployment. Apply any pending migration separately with the production `DIRECT_URL` before deploying code that expects the new schema. Do not put `prisma migrate deploy` in the Vercel build command: preview deployments should not change the production database.

## Cutover checks

1. Deploy the API and confirm `https://<api-domain>/api/health/ready` returns `{"status":"ready","database":"connected"}`.
2. Set the Render `VITE_API_BASE_URL` and redeploy the frontend.
3. Verify login, email OTP, password reset, cookies, attendance, and payroll from the public Render URL.
4. If browser login cookies are blocked across the default `onrender.com` and `vercel.app` domains, configure frontend and API custom subdomains under the same domain, then set `CLIENT_URL`, `VITE_API_BASE_URL`, and cookie settings to those origins.
5. Remove old services only after the replacement has passed these checks.
