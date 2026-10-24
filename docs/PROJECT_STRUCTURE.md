# Project structure guide

- `client/`: React frontend, built with Vite and styled with Tailwind CSS.
- `client/src/pages/`: route-level screens grouped by feature.
- `client/src/components/`: reusable UI, layout, and shared components.
- `client/src/context/`: shared React state such as authentication and theme.
- `client/src/services/`: API calls to the Express backend.
- `server/src/app.js`: Express middleware and API route registration.
- `server/src/server.js`: starts the HTTP server.
- `server/src/routes/`: API endpoints, grouped by feature.
- `server/src/controllers/`: HTTP request/response handling.
- `server/src/services/`: business logic.
- `server/src/middleware/`: authentication and role authorization.
- `server/prisma/schema.prisma`: database schema and relations.
- `server/.env.example`: safe template for local environment variables.

We will keep route handlers, business logic, and database access separated as the project grows.
