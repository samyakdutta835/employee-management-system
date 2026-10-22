# Employee Management System

PERN-stack employee management system using PostgreSQL, Express, React, and Node.js. The frontend uses JavaScript only (no TypeScript) and Tailwind CSS.

## Planned features
- Role-based access for proprietor, manager, and employee
- Public registration requiring proprietor approval before activation
- Employee directory and profile management
- Web attendance with optional location verification
- Leave requests, announcements, and reports
- Light/dark theme toggle
- Payroll deferred to a later phase

## Setup
1. Install Node.js LTS and PostgreSQL.
2. Run `npm install`, `npm install --prefix client`, and `npm install --prefix server`.
3. Copy `server/.env.example` to `server/.env` and configure database URL and JWT secret.
4. Run `npm run dev`.

This is a starter scaffold; application features will be implemented phase by phase.
