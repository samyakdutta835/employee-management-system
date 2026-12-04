# SCTC production operations

## Required deployment settings

Set these on the Vercel API project before serving production traffic:

- `DATABASE_URL`: pooled PostgreSQL URL for application traffic.
- `DIRECT_URL`: direct PostgreSQL URL for controlled Prisma migrations.
- `MFA_ENCRYPTION_KEY`: one private, stable 32-byte key (64 hexadecimal characters). Generate it with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Do not rotate it without an MFA re-enrollment plan; active TOTP secrets use it for decryption.
- MFA setup requires the proprietor's current password, then an authenticator code. Save the one-time recovery codes outside the application.
- `RATE_LIMIT_PEPPER`: a private random string used to hash IP-and-route rate-limit keys. Set it to a different value from `OTP_PEPPER` if possible.
- `OPS_ALERT_WEBHOOK_URL` (optional): an HTTPS incident webhook. Alerts contain request ID, route, status, and error code only; no request body, email, IP, or credential data.

Keep `RESEND_API_KEY`, `OTP_PEPPER`, and `PROPRIETOR_SETUP_TOKEN` private as well. CI uses test-only values and does not access production secrets.

## Database backups and recovery

Enable the database provider's point-in-time recovery and automated backups for the production Neon project. Keep a separate encrypted logical backup outside the application host at least daily, retain a documented retention window, and run a restore drill to a separate database before relying on it. Never store database exports, database URLs, MFA keys, or OTP secrets in this repository. Confirm the latest successful backup and restore contact before each production release.

## Release and verification

GitHub Actions validates the Prisma schema, applies migrations to temporary PostgreSQL, runs server unit tests, and builds the Vite frontend. Apply production migrations as a separate, controlled step before deploying API code; do not run migrations from Vercel preview builds. After rollout, verify `/api/health/ready`, email delivery, proprietor MFA, branch attendance/leave rules, and payroll approval/payment reconciliation with test accounts.

## Payroll scope

SCTC stores salary components and payroll records in INR and provides approval, payment-advice CSV, and manual payment reconciliation. Statutory tax, provident fund, ESI, professional tax, and any other withholding remain out of scope until SCTC supplies accountant-approved written rules, effective dates, eligibility conditions, caps, rounding rules, and examples. Do not enter estimated legal rates into production.
