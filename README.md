# SCTC People, in sync

A responsive employee operations workspace for a single organization with multiple branches. SCTC brings staff records, location-aware attendance, leave, payroll records, reports, and approvals into one role-controlled application.

> **Product scope:** this codebase currently models one organization per deployment. It is suitable for a dedicated customer installation. It is not a multi-tenant SaaS platform; do not place multiple customers in the same deployment/database.

## What it includes

- Employee registration, email verification, proprietor approval, profiles, and account status management.
- Proprietor, senior staff, and employee roles with server-enforced permissions and branch-scoped access.
- Branch management and configurable office rules, time zones, holidays, announcements, and policies.
- Attendance history and review, with optional branch geofencing. Verified staff sign-in starts attendance automatically; location loss can close attendance for review.
- Leave requests, balances, approval workflows, and notifications.
- Office reports and CSV exports.
- Monthly INR payroll recordkeeping and private payslip PDFs. Payroll does not transfer money or calculate statutory deductions.
- Audit history, session management, and optional multi-factor authentication.

## Technology

| Area | Technology |
| --- | --- |
| Web app | React, Vite, Tailwind CSS |
| API | Node.js, Express |
| Data | PostgreSQL, Prisma |
| Authentication | scrypt password hashing, server-side sessions, HttpOnly cookies |
| Email | Resend for verification and password recovery |
| Maps | OpenStreetMap by default; optional Google Maps |

## Requirements

- Node.js 22 LTS and npm
- PostgreSQL (Neon is supported)
- Git
- Optional: a Resend account for production email delivery

## Local setup

### 1. Install dependencies

Run from the repository root:

```bash
cd server
npm ci
cd ../client
npm ci
```

### 2. Configure the API

Create `server/.env` from [`server/.env.example`](server/.env.example). Set `DATABASE_URL` to the pooled connection URL and `DIRECT_URL` to the direct connection URL for a **development-only** PostgreSQL database. Never point local setup commands at production.

Generate private secrets locally; do not commit or share them:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Use a fresh first value for `PROPRIETOR_SETUP_TOKEN`; use a 64-character hex value for `MFA_ENCRYPTION_KEY`. Set a stable `OTP_PEPPER` of at least 32 characters. Configure `RESEND_API_KEY` and a verified `EMAIL_FROM` for email verification and password recovery. Keep the `.env` file private.

### 3. Prepare the development database

From `server/`:

```bash
npm run prisma:generate
npm run prisma:deploy
npm run prisma:seed
```

Create the first proprietor through the app’s setup screen using `PROPRIETOR_SETUP_TOKEN`. First-proprietor setup closes once an owner account exists.

### 4. Start the API and web app

Use two terminals from the repository root.

```bash
cd server
npm run dev
```

```bash
cd client
npm run dev
```

Open the Vite address shown in the client terminal (normally `http://localhost:5173`). Vite proxies `/api` to `http://localhost:5000`. If the API uses another origin, set `VITE_API_BASE_URL` in `client/.env` using [`client/.env.example`](client/.env.example).

## Useful commands

| Command | Run from | Purpose |
| --- | --- | --- |
| `npm run dev` | `client/` or `server/` | Start the local app or API |
| `npm run build` | `client/` | Create the production frontend build |
| `npm run test:e2e` | `client/` | Run desktop and mobile Playwright checks |
| `npm test` | `server/` | Run API unit and workflow tests |
| `npm run security:audit` | `server/` | Audit server dependencies (includes documented temporary Prisma tooling exceptions) |
| `npm audit --audit-level=high` | `client/` | Audit client dependencies |
| `npx prisma validate` | `server/` | Validate the Prisma schema |
| `npm run prisma:deploy` | `server/` | Apply checked-in migrations to the configured database |
| `npm run prisma:seed` | `server/` | Seed the office and default branch |
| `npm run maintenance:preview` | `server/` | Preview supported maintenance actions |

The full backend workflow test requires a **fresh, disposable local** PostgreSQL database named with a `_ci` or `_test` suffix. Set both `DATABASE_URL` and `TEST_DATABASE_URL` to that same local database before running it. The test refuses Neon or other remote databases. GitHub Actions provisions this database for CI.

## Configuration

Use the example files as the source of truth for supported variables. Never commit `.env` files or put server secrets in `VITE_*` variables; Vite variables are public in the browser bundle.

### API environment

- `DATABASE_URL`, `DIRECT_URL`: pooled application and direct migration PostgreSQL URLs.
- `CLIENT_URL`: allowed frontend origin(s), comma-separated if required.
- `PROPRIETOR_SETUP_TOKEN`: one-time first-owner setup secret.
- `OTP_PEPPER`, `MFA_ENCRYPTION_KEY`: stable private keys required for account security features.
- `RESEND_API_KEY`, `EMAIL_FROM`: production email delivery.
- `COOKIE_SAME_SITE`: `lax` for same-site deployments; `none` only for cross-site HTTPS deployments.
- `LOCATION_CRON_SECRET`: secret used by the scheduled unattended-location-session cleanup workflow.

### Frontend environment

- `VITE_API_BASE_URL`: API origin when the default local Vite proxy is not used.
- `VITE_MAP_PROVIDER`: `opensource` by default; set to `google` to use Google Maps.
- `VITE_GOOGLE_MAPS_API_KEY`, `VITE_GOOGLE_MAPS_MAP_ID`: optional browser-restricted Google Maps configuration.
- `VITE_OVERPASS_URL`: optional compatible OpenStreetMap Overpass endpoint for nearby places.

## Attendance and location

Each branch can have its own center and allowed radius. Staff must grant location permission and sign in within the configured branch area. A verified sign-in automatically starts attendance; verified location loss ends the session and records checkout at the last verified position for manager review.

Browser GPS updates can pause when a tab or device is in the background. GPS readings can be inaccurate indoors and can be spoofed. The app cannot promise continuous background tracking or strong proof of physical presence. Enable and test the GitHub Actions location-expiry workflow if unattended sessions should be closed on a schedule. Review [Branch location attendance](docs/BRANCH-LOCATION-ATTENDANCE.md) before enabling this feature for staff.

## Production deployment

Use separate databases and secrets for development, staging, and production. The production database must not be `worklance_dev`.

1. Configure the production API environment with the production database URLs, allowed frontend origin, email credentials, and fresh security secrets.
2. Configure the frontend API origin and public map settings in the frontend host.
3. Run CI and review the exact migration set.
4. Take and verify a production backup before applying migrations.
5. Apply migrations with the **Production database migration** GitHub Actions workflow. It requires the production database secrets and the exact confirmation phrase `MIGRATE_PRODUCTION`.
6. Deploy the frontend and API from the same reviewed commit.
7. Verify health checks, proprietor sign-in, email delivery, branch location settings, attendance, and role restrictions in staging before inviting staff.
8. Enable and manually run the **Encrypted production backup**, **Production health**, and **Expire unattended location sessions** workflows. Set their required repository variables and secrets as documented in each workflow.

Do not run `prisma:migrate` or `prisma:deploy` until you have checked which database the environment points to. `prisma:deploy` applies migrations; it does not create a backup or roll back data.

## Security and data handling

- API permissions are enforced server-side; frontend visibility is not an authorization boundary.
- Sessions use secure, HttpOnly cookies and can be revoked. Password reset revokes active sessions.
- Raw staff GPS coordinates are not persisted by the location feature. Attendance and audit records may still be employment records; limit access and retention according to your organization’s policy and applicable law.
- Use HTTPS in all deployed environments. Restrict Google Maps browser keys by referrer and enabled API.
- Do not use sample or shared test passwords in production. Rotate any credential that has been shared.
- Review backup restore procedures periodically; a successful archive upload alone does not prove a recoverable backup.

## Scope and operational notes

- The app currently supports a single organization per deployment. Multi-customer SaaS use needs tenant isolation, onboarding, and billing work first.
- Payroll is manual recordkeeping in INR. It does not calculate income tax, provident fund, ESI, professional tax, or other statutory contributions and does not make payments. Have payroll amounts reviewed by qualified staff.
- Public OpenStreetMap and Overpass services have usage limits and no service guarantee. Google Maps may require billing and can incur charges.
- Browser-based geofencing is a convenience and attendance control, not tamper-proof location verification.

## License

No license has been selected for this repository yet. Until a license is added, all rights are reserved by default. Choose a license with the project owner before distributing or selling copies. Third-party dependencies and map data have their own terms.
