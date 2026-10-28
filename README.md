# Employee Management System

A single-office employee management application built with **PERN**, **JavaScript**, **Prisma**, and **Tailwind CSS**. Designed for an initial team of 25–40 employees, with multi-branch support planned for the final phase.

## Stack
- Frontend: React + Vite, JavaScript, Tailwind CSS, Lucide React
- Backend: Node.js + Express, JavaScript
- Database: PostgreSQL hosted on Neon
- ORM: Prisma
- Authentication: planned with password hashing, secure sessions/token handling, and server-enforced role-based access

## Roles and account access
- **Proprietor:** full access to company data, users, role assignments, policies, and settings.
- **Senior staff:** day-to-day office operations, with permissions set by the proprietor. They cannot grant proprietor access or change ownership.
- **Employee:** self-service access to their own profile, attendance, and leave requests, plus any shared company information.
- **New employee account:** self-registration creates a pending account. A proprietor must approve it before it can access the workspace. Registration never lets someone choose a privileged role.

The API will enforce every permission. Hiding a button or page in React is not an authorization control. The first proprietor account will be created through a controlled setup step, not public registration.

## Worklance implementation phases

We will complete and review one phase at a time. The initial release is for one office and about 25–40 employees; branch support is deliberately saved for the final phase.

1. **Foundation and product rules** — confirm the role boundaries and office policies as needed; establish the Worklance app shell, responsive navigation, Tailwind design tokens, accessible light/dark theme toggle with saved preference, route structure, API health connection, and local environment guidance.
2. **Database foundation** — connect PostgreSQL through Prisma, define the initial single-office data model and constraints, create the first migration, and add safe database setup/seed steps. Keep credentials in local environment files.
3. **Authentication and approvals** — implement secure sign-up, login/logout, password hashing, session/token handling, pending-account approval, first-proprietor setup, and server-side role/permission middleware.
4. **Employee directory and profiles** — let authorized staff review and maintain employee records; let employees view and update allowed personal fields; support search, filters, and account status.
5. **Attendance** — implement employee check-in/check-out, attendance history, staff corrections with an audit trail, and office-defined work-day rules.
6. **Leave management** — request leave, review and approve/decline it according to role, track balances/status, and prevent conflicting or invalid requests.
7. **Office operations** — add the official workflows the office needs, such as working hours, holidays, announcements, and shared policies. Confirm which of these are in scope before building this phase.
8. **Dashboards, reporting, and notifications** — provide role-appropriate summaries, operational reports/exports, and in-app updates for approvals and requests.
9. **Payroll and payslips** — only after compensation rules, currency, pay periods, and applicable local requirements are defined; restrict access to authorized roles.
10. **Branches (final phase)** — add branch records, employee assignment, branch-aware filtering and permissions, and migration of existing single-office records.

### Current position

**Phases 1 and 2 are complete.** The single-office Prisma schema, initial migration, and idempotent office seed are in place. The development app connects to the `worklance_dev` database in Neon; its migration has been applied and the main office seeded. The pre-existing `neondb` database had a different schema and migration history, so it was left untouched. **Next: Phase 3, authentication and approvals.** Replace the placeholder `JWT_SECRET` in the private `server/.env` before implementing authentication. Dashboard names and figures remain illustrative preview content.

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
2. In Neon, create a separate development database named `worklance_dev` (for example, from the SQL Editor with `CREATE DATABASE worklance_dev;`). Copy `server/.env.example` to `server/.env`; set `DATABASE_URL` to the pooled URL and `DIRECT_URL` to the direct, unpooled URL for `worklance_dev`. Keep `server/.env` private; it is ignored by Git. Set a strong `JWT_SECRET` before starting Phase 3 authentication.
3. From `server/`, generate Prisma Client, apply the checked-in migrations, and seed the single office:
   ```bash
   npm run prisma:generate
   npm run prisma:migrate
   npm run prisma:seed
   ```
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
