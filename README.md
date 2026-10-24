# Employee Management System

A single-office employee management application built with **PERN**, **JavaScript**, **Prisma**, and **Tailwind CSS**. Designed for an initial team of 25–40 employees, with multi-branch support planned for the final phase.

## Stack
- Frontend: React + Vite, JavaScript, Tailwind CSS, Lucide React
- Backend: Node.js + Express, JavaScript
- Database: PostgreSQL hosted on Neon
- ORM: Prisma
- Authentication: planned with password hashing, secure sessions/token handling, and server-enforced role-based access

## Roles
- **Proprietor:** full access; approves registrations and manages staff and office settings.
- **Senior staff:** manages designated office operations, attendance, and leave reviews.
- **Employee:** manages permitted personal profile details, attendance, and leave requests.

The backend must enforce authorization. Frontend-only role checks are not security controls.

## Planned phases
1. Project setup and environment verification
2. Database fundamentals, Prisma schema, and migrations
3. Registration, login, approval workflow, and role-based authorization
4. Employee directory and profiles
5. Attendance and leave management
6. Dashboards, reports, notifications, and light/dark mode
7. Payroll and payslips
8. Final phase: branch management and branch-specific access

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
2. Copy `server/.env.example` to `server/.env` and add your Neon connection string and a strong JWT secret. Never commit `.env`.
3. Configure the Prisma datasource and schema in `server/prisma/schema.prisma` as we implement the database step.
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
