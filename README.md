# YCTC Employee Management System

A single-organization employee management system for YCTC. Branch management is intentionally out of scope.

## Stack
- Frontend: React + Vite, React Router, Axios, Tailwind CSS 3, Lucide React, Recharts
- Backend: Node.js + Express
- Database: PostgreSQL + Prisma 6.19.0
- Security foundations: bcryptjs, JWT, Zod, Helmet

## Project layout
- `client/` — React frontend
- `server/` — Express API, Prisma schema, seed script

## Prerequisites
- Node.js 20+ (LTS recommended)
- npm
- PostgreSQL database (local or managed, e.g. Neon)

## Setup

### 1. Configure the backend
```bash
cd server
npm install
copy .env.example .env
```
On macOS/Linux, use `cp .env.example .env` instead of `copy`.
Edit `server/.env` and set `DATABASE_URL` and a long random `JWT_SECRET`.

### 2. Set up the database
```bash
npx prisma format
npx prisma validate
npx prisma migrate dev --name init
npx prisma generate
npm run db:seed
```

### 3. Start the backend
```bash
npm run dev
```
API health check: `http://localhost:5000/api/health`

### 4. Start the frontend (new terminal)
```bash
cd client
npm install
copy .env.example .env
npm run dev
```
Open the Vite URL printed in the terminal, usually `http://localhost:5173`.

## Initial role model
- `PROPRIETOR`: full system control, including role/security settings
- `SENIOR_EMPLOYEE`: operational management permissions
- `EMPLOYEE`: self-service access to personal information, attendance, leave, payslips, announcements

The initial seed script creates no default login and does not insert a hard-coded password. Create the first proprietor account through the secure setup flow added in the authentication phase.

## Development phases
1. Project setup and database
2. Authentication and roles
3. Employees and dashboard
4. Attendance
5. Leave management
6. Salary and payroll
7. Announcements and reports
8. Testing and deployment

## Important
- Never commit `.env` files or real credentials.
- Use backend authorization checks for every protected route; hiding frontend controls is not security.
- Validate inputs and test backups before using the system for real office records.
