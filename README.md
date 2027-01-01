# SCTC Employee Management System

For branch geofencing setup and session cleanup, see [Branch location attendance](docs/BRANCH-LOCATION-ATTENDANCE.md).

A single-company employee management application with multiple branch locations, built with **PERN**, **JavaScript**, **Prisma**, and **Tailwind CSS**. Designed for an initial team of 25–40 employees.

## Stack
- Frontend: React + Vite, JavaScript, Tailwind CSS, Lucide React
- Backend: Node.js + Express, JavaScript
- Database: PostgreSQL hosted on Neon
- ORM: Prisma
- Authentication: scrypt password hashing, opaque server-side sessions, HttpOnly cookies, and server-enforced role/permission checks

## Roles and account access
- **Proprietor:** full access to company data, users, role assignments, policies, and settings.
- **Senior staff:** day-to-day operations with permissions set by the proprietor and limited to their assigned branch. They cannot grant proprietor access or change ownership.
- **Employee:** self-service access to their own profile, attendance, and leave requests, plus any shared company information.
- **New employee account:** self-registration creates a pending account in the default branch. A proprietor must approve it before it can access the workspace and can reassign it to another branch. Registration never lets someone choose a privileged role.

The API will enforce every permission. Hiding a button or page in React is not an authorization control. The first proprietor account will be created through a controlled setup step, not public registration.

## SCTC implementation phases

We will complete and review one phase at a time. Payroll uses monthly INR records with manual, office-entered amounts; it does not automate statutory calculations.

1. **Foundation and product rules** — confirm the role boundaries and office policies as needed; establish the SCTC app shell, responsive navigation, Tailwind design tokens, accessible light/dark theme toggle with saved preference, route structure, API health connection, and local environment guidance.
2. **Database foundation** — connect PostgreSQL through Prisma, define the initial single-office data model and constraints, create the first migration, and add safe database setup/seed steps. Keep credentials in local environment files.
3. **Authentication and approvals** — implement secure sign-up, login/logout, password hashing, session/token handling, pending-account approval, first-proprietor setup, and server-side role/permission middleware.
4. **Employee directory and profiles** — let authorized staff review and maintain employee records; let employees view and update allowed personal fields; support search, filters, and account status.
5. **Attendance** — implement employee check-in/check-out, attendance history, staff corrections with an audit trail, and office-defined work-day rules.
6. **Leave management** — request leave, review and approve/decline it according to role, track balances/status, and prevent conflicting or invalid requests. Initial annual and sick leave allowances use office defaults; policy configuration is part of Phase 7.
7. **Office operations** — configure work hours, workdays, timezone, and leave allowances; manage office holidays, announcements, and shared policies.
8. **Dashboards, reporting, and notifications** — provide role-appropriate summaries, operational reports/exports, and in-app updates for approvals and requests.
9. **Payroll and payslips** — maintain monthly compensation in INR, prepare branch-scoped draft runs, review manual adjustments, finalize records, record payment status, and provide private employee payslips.
10. **Branches** — add branch records, employee assignment, branch-aware filtering and permissions, and migration of existing single-office records.

### Current position

**Phases 1–8 and 10 are implemented; Phase 9 payroll is implemented in the application and its migration must be applied to each database before use.** The Prisma schema, migrations, and idempotent office seed are in place. The development app uses the `worklance_dev` database in Neon. The pre-existing `neondb` database had a different schema and migration history, so it was left untouched. Phase 3 provides first-proprietor setup, employee registration and approval, login/logout, server-side sessions, and role/permission checks. Phase 4 adds a permission-checked employee directory, profile editing, employee self-service for name and phone, directory search and filters, and proprietor-only account suspension/reactivation. Phase 5 adds office-local attendance records, employee check-in/out and history, and permission-checked team review with audited corrections. Phase 6 adds leave requests, employee cancellation of pending requests, office-scoped reviewer decisions, yearly balance tracking, conflict checks, and audit entries. Phase 7 adds configurable office rules, holidays, shared announcements, and policies. Phase 8 provides role-appropriate live summaries, permission-gated operational reports and CSV exports, and in-app notifications for account and leave-request activity. Leave-day counts are saved when a request is submitted so future rule changes do not alter existing requests. The Phase 10 migration creates a default branch and assigns existing accounts to it. The SCTC branding migration renames the current default branch to **SCTC Bandel Branch** without changing linked employee records; proprietors can later create additional branches and reassign employees. Senior staff access is scoped to their assigned branch. Before using a new migration on a database, confirm the Neon connection points to the intended database, then run `npm run prisma:generate` and `npm run prisma:deploy` from `server/`. Create the first proprietor through the setup screen before using the workspace.

For local development, start the server and client in separate terminals. Vite forwards `/api` requests to `http://localhost:5000` by default:

```bash
# Terminal 1
cd server
npm run dev
```

```bash
# Terminal 2
cd client
npm run dev
```

If the API is hosted on a different origin, copy `client/.env.example` to `client/.env` and set `VITE_API_BASE_URL`.

## Prerequisites
- Node.js LTS and npm
- Git
- VS Code
- A Neon PostgreSQL project

## Getting started
1. Install dependencies:
   ```bash
   cd client
   npm install
   cd ../server
   npm install
   ```
2. In Neon, create a separate development database named `worklance_dev` (for example, from the SQL Editor with `CREATE DATABASE worklance_dev;`). Copy `server/.env.example` to `server/.env`; set `DATABASE_URL` to the pooled URL and `DIRECT_URL` to the direct, unpooled URL for `worklance_dev`. Keep `server/.env` private; it is ignored by Git. Generate a random `PROPRIETOR_SETUP_TOKEN` with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"` and save it in `server/.env`. The first account setup form asks for this value from the private environment file; setup becomes unavailable after a proprietor is created.
3. From `server/`, generate Prisma Client, apply the checked-in migrations, and seed the office and default branch:
   ```bash
   npm run prisma:generate
   npm run prisma:migrate
   npm run prisma:seed
   ```
   For a deployed environment, use `npm run prisma:deploy` to apply checked-in migrations without resetting data.
4. Run the frontend and backend in separate terminals:
   ```bash
   # Terminal 1
   cd client
   npm run dev
   ```
   ```bash
   # Terminal 2
   cd server
   npm run dev
   ```

This ZIP is a starter scaffold, not a completed or production-ready system. We will implement and verify each feature step by step.

## Phase 3 setup notes

- Keep `PROPRIETOR_SETUP_TOKEN` private. Use a randomly generated value at least 32 characters long and do not commit `server/.env`.
- Start the API and client, open the client, and create the first proprietor with the setup key. After that account exists, create additional employee accounts through registration; a proprietor reviews them in **Approvals**.
- Sessions are stored server-side and the browser receives only an HttpOnly cookie. Session records expire after seven days and are revoked on logout.
- Senior staff access is assigned by the proprietor from **Approvals & access**. The API does not allow assigning the proprietor role through staff management.

## Phase 4 notes

- **People** is available to the proprietor and senior staff with the `MANAGE_EMPLOYEES` permission. The API enforces this permission and scopes directory queries to the signed-in user's office.
- Authorized staff can search by name, email, job title, or employee code, filter by account status and role, and update employee names, phone numbers, job titles, and employee codes.
- Employees can update their own first name, last name, and phone number from **My profile**. Account email, role, and status are maintained by the office.
- Only the proprietor can suspend or reactivate an employee or senior staff account. Suspended accounts cannot continue using their existing sessions.

## Phase 5 notes

- Attendance dates use the office timezone, and the configured working days determine whether a check-in can be started. An open attendance record can be checked out later, including after midnight.
- All signed-in users can record and view their own attendance. The proprietor and senior staff with `REVIEW_ATTENDANCE` can review team records and correct check-in/out timestamps.
- Every staff correction requires a reason and creates an `ATTENDANCE_CORRECTED` audit entry with the previous and updated timestamps.
- Apply the new migration in an existing environment with `cd server && npm run prisma:deploy`.

## Phase 6 notes

- Employees can request annual, sick, unpaid, and other leave, review their request history, and cancel requests while they are pending.
- Leave is counted using the office's configured working days. Date ranges that overlap another pending or approved request are rejected.
- Annual and sick balances are tracked by calendar year. Pending requests reserve days; approvals count as used days. The initial office defaults are 20 annual and 10 sick working days per year. Unpaid and other leave do not draw from these balances.
- The proprietor and senior staff granted `REVIEW_LEAVE` can review requests for their office. Declines require a note. Request submission, cancellation, and decisions are audited.
- Apply the Phase 6 migration in an existing environment with `cd server && npm run prisma:deploy`.

## Phase 7 notes

- The **Settings** page lets the proprietor and senior staff with `MANAGE_OFFICE_SETTINGS` update the office name, timezone, scheduled workdays, daily hours, and yearly annual/sick leave allowances.
- Office holidays are visible to all employees. Authorized office managers can add, edit, and remove dates. Holidays block attendance check-in and are excluded from the calculated workdays of new leave requests.
- Authorized office managers can publish, draft, edit, and remove announcements and shared policies. Employees can read published content; drafts stay private to managers.
- Settings, holiday, announcement, and policy changes create audit entries. Existing leave requests retain the workday counts recorded when submitted.
- Apply the Phase 7 migration in an existing environment with `cd server && npm run prisma:deploy`.

## Phase 8 notes

- The overview uses live office-local attendance, leave balances, review queues, upcoming time off, and published announcements. Employees see their personal summary; users with `VIEW_REPORTS` see office-level metrics; proprietor-only account approvals remain restricted.
- **Reports** is available to the proprietor and senior staff granted `VIEW_REPORTS`. It summarizes attendance and leave activity and exports attendance or leave CSV files for a selected range of up to 366 days.
- In-app notifications are private to each recipient. They cover new employee registrations, account approvals, leave requests, cancellations, and review decisions; users can mark one or all notifications read.
- Apply the Phase 8 migration in an existing environment with `cd server && npm run prisma:deploy`.

## Phase 9 status

- Monthly payroll records use INR and `DECIMAL(12,2)` amounts. Each branch can have one payroll run per month.
- Authorized proprietors have full payroll access; senior staff need the new `MANAGE_PAYROLL` permission and are restricted to their assigned branch. Employees can view only their own finalized or paid payslips.
- Proprietors can review and download finalized or paid payslips for employees in their office, with branch and month filters. A proprietor is excluded from compensation setup, payroll runs, and personal payslips.
- Employee and proprietor payslip views include a direct PDF download; employees can download only their own payslips.
- Payroll managers maintain a monthly base amount and recurring earning/deduction lines. Draft runs snapshot these values and allow manual one-off earning/deduction adjustments. Finalizing locks the run and publishes payslips; marking a run paid only records its status and does not transfer funds.
- Payroll does not prorate by attendance or calculate income tax, provident fund, ESI, professional tax, or other statutory contributions. Verify applicable Indian central/state rules and enter reviewed amounts manually. This module is a recordkeeping feature, not a compliance calculator.
- Apply the Phase 9 migration to the intended database with `cd server`, `npm run prisma:generate`, and `npm run prisma:deploy`. Do not apply it to a Neon database until its connection target is confirmed.

## Phase 10 notes

- Branches belong to the existing office. Each branch has a code, name, optional address, active status, and a default-for-new-accounts setting.
- The migration creates a `MAIN` / **SCTC Bandel Branch** for each existing office and assigns current users to it. Existing attendance, leave, and account records remain linked through their employees.
- Proprietors can create and maintain branches, choose the default branch, filter people/attendance/leave/reports by branch, and reassign non-proprietor accounts. A branch with assigned accounts cannot be deactivated; move them first.
- Senior staff retain their existing granted permissions, scoped to their assigned branch by the API. Employees and senior staff cannot switch branch filters to access another branch.
- Branch support is implemented. When setting up an existing database, confirm the connection target before applying migrations; from `server/`, run `npm run prisma:generate`, `npm run prisma:deploy`, and `npm run prisma:seed`.

## Account security notes

- Employee account requests require a single-use six-digit email verification code. Password recovery also requires a six-digit code; codes expire after 10 minutes, allow at most five attempts, and completing a reset revokes the account's active sessions.
- Production email delivery uses Resend. Configure `RESEND_API_KEY` and `EMAIL_FROM` with a verified sender, and set `OTP_PEPPER` to a private random value of at least 32 characters. Keep the pepper stable so outstanding codes remain verifiable.
- Configure Resend locally as well as in production. The app does not expose OTPs in its API responses or interface.
- Apply the email OTP schema migration with `cd server`, `npm run prisma:generate`, and `npm run prisma:deploy`.
