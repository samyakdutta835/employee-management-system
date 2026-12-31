# SCTC production operations

## Production setup checklist

1. Use separate Neon branches and separate Render/Vercel projects for staging and production. Keep production secrets out of preview deployments. Require CI checks and review on the production branch.
2. Configure the `production` GitHub environment with required reviewers and deployment branch restrictions. Add environment secrets `PRODUCTION_DATABASE_URL` and `PRODUCTION_DIRECT_URL`. Run **Production database migration** manually after reviewing the SQL and backup, entering `MIGRATE_PRODUCTION`. The workflow only runs after environment approval if you enable that protection. Coordinate deployment so the API does not run against an incompatible schema.
3. Set repository variables `SCTC_API_URL` and `SCTC_FRONTEND_URL` to the public HTTPS origins. The **Production health** workflow checks both every 30 minutes when these variables are set. Optionally add the `OPS_ALERT_WEBHOOK_URL` secret. GitHub schedules can be delayed, so use a dedicated uptime service for critical availability alerts.
4. Set up a domain you control with frontend and API subdomains under the same parent domain. Configure DNS and TLS in Render and Vercel, update `CLIENT_URL` and rebuild Render with `VITE_API_BASE_URL`. Use `COOKIE_SAME_SITE=lax` for same-site subdomains. For separate hosting domains use `none` with HTTPS and verify browser cookie behavior. Apply the Render headers from `render.yaml` to existing services if the Blueprint is not managing them.
5. Verify Resend delivery to a real inbox, including spam and bounce logs. Configure provider alerts for delivery failures. API acceptance logs do not prove delivery. Enable proprietor MFA and save recovery codes securely.
6. Review audit history and test payroll approval, reconciliation, PDF downloads and employee access using staging accounts. Keep payroll calculations and statutory review with the responsible payroll professional.

## Automated backups

Enable Neon point-in-time recovery according to your plan. The optional **Encrypted production backup** workflow runs daily when the repository variable `SCTC_BACKUP_ENABLED` is `true`. Set the `production-backups` environment secrets `PRODUCTION_DIRECT_URL` and `BACKUP_PASSPHRASE` (a strong random value of at least 32 characters), and set `PG_MAJOR` to the Neon PostgreSQL major version. The workflow streams a custom-format dump into an encrypted, authenticated archive. GitHub retains the encrypted artifact for 30 days subject to organization limits. Restrict artifact access and keep the passphrase in a separate password manager. Monitor workflow failures and copy backups to an independent protected store if required by your recovery policy.

For a restore drill, download the archive and its `.hmac` file from the same run. Set `BACKUP_PASSPHRASE` privately, run `node scripts/backup-integrity.mjs verify sctc-backup.dump.enc`, then decrypt with `openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_PASSPHRASE -in sctc-backup.dump.enc -out sctc-backup.dump`. Restore with a matching PostgreSQL `pg_restore` into a newly created, isolated test database. Verify schema, counts and application behavior. Never restore over production during a drill. Securely remove the plaintext dump after verification. Record the result and recovery time.

## Maintenance and privacy

From `server`, `npm run maintenance:preview` counts expired sessions, OTPs, MFA challenges, rate-limit buckets and old read notifications. Review the target database and counts before running `npm run maintenance:apply` with `MAINTENANCE_CONFIRM=expired-data-only` set in the environment. Read notification retention defaults to 180 days and can be set with `READ_NOTIFICATION_RETENTION_DAYS` (30–3650). No payroll, attendance, leave or audit records are deleted by this script.

Employees can download their own profile, attendance, leave, published payslips and notifications from My profile. Each collection is capped at 5,000 records and the export identifies any truncation. Handle correction and deletion requests through the office, considering applicable retention obligations. Restrict access to downloaded files and agree retention periods with your organization.

## Dependency review

CI checks all dependencies. Prisma 6 configuration tooling currently brings in `deepmerge-ts` and `effect` advisories. The audit script permits only the listed Prisma tooling advisories until 2027-02-01 and fails for new high or critical findings. Review the exception before that date, test a supported Prisma upgrade, and remove the exception when patched. The CLI is used for builds and migrations. This exception does not establish that the entire dependency tree is vulnerability-free.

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
