import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { randomUUID } from 'node:crypto';
import { prisma } from './config/prisma.js';
import authRoutes from './routes/auth.js';
import approvalRoutes from './routes/approvals.js';
import employeeRoutes from './routes/employees.js';
import attendanceRoutes from './routes/attendance.js';
import leaveRoutes from './routes/leave.js';
import officeRoutes from './routes/office.js';
import dashboardRoutes from './routes/dashboard.js';
import reportRoutes from './routes/reports.js';
import notificationRoutes from './routes/notifications.js';
import branchRoutes from './routes/branches.js';
import payrollRoutes from './routes/payroll.js';
import auditRoutes from './routes/audit.js';
import locationRoutes from './routes/location.js';
import { HttpError } from './utils/http.js';

const app = express();
app.set('trust proxy', 1);
let lastOpsAlertAt = 0;

function sendOpsAlert({ requestId, method, path, status, code }) {
  const webhook = process.env.OPS_ALERT_WEBHOOK_URL;
  const now = Date.now();
  if (!webhook || now - lastOpsAlertAt < 5 * 60_000) return;
  let target;
  try { target = new URL(webhook); } catch { return; }
  if (target.protocol !== 'https:') return;
  lastOpsAlertAt = now;
  fetch(target, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event: 'sctc_api_error', requestId, method, path, status, code }),
    signal: AbortSignal.timeout(3000),
  }).catch(() => {});
}
const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(helmet());
app.use((req, res, next) => {
  const supplied = String(req.headers['x-request-id'] || '');
  req.requestId = /^[A-Za-z0-9_-]{8,80}$/.test(supplied) ? supplied : randomUUID();
  res.setHeader('X-Request-Id', req.requestId);
  const started = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
    console.log(JSON.stringify({ level: res.statusCode >= 500 ? 'error' : 'info', timestamp: new Date().toISOString(), requestId: req.requestId, method: req.method, path: req.path, status: res.statusCode, durationMs: Math.round(durationMs) }));
  });
  next();
});
app.use(cors({
  origin(origin, callback) {
    callback(null, !origin || allowedOrigins.includes(origin));
  },
  credentials: true,
}));
app.use(express.json({ limit: '1mb' }));
app.use((req, _res, next) => {
  req.cookies = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    const name = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    try {
      req.cookies[name] = decodeURIComponent(value);
    } catch {
      req.cookies[name] = '';
    }
  }
  next();
});
app.use((req, _res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && req.headers.origin && !allowedOrigins.includes(req.headers.origin)) {
    return next(new HttpError(403, 'This request origin is not allowed.', 'ORIGIN_NOT_ALLOWED'));
  }
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', message: 'SCTC API is running' });
});

app.get('/api/health/ready', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ready', database: 'connected' });
  } catch {
    res.status(503).json({ status: 'not_ready', database: 'unavailable' });
  }
});

app.use('/api/auth', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); }, authRoutes);
app.use('/api/approvals', approvalRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/leave', leaveRoutes);
app.use('/api/office', officeRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/branches', branchRoutes);
app.use('/api/payroll', payrollRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/location', locationRoutes);

app.use((_req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

app.use((error, req, res, _next) => {
  if (error instanceof SyntaxError && 'body' in error) {
    return res.status(400).json({ error: 'Request body must contain valid JSON.' });
  }
  const status = Number.isInteger(error.status) ? error.status : 500;
  if (status >= 500) {
    const code = error.code || 'INTERNAL_ERROR';
    console.error(JSON.stringify({ level: 'error', event: 'api_error', requestId: req.requestId, code, name: error.name }));
    sendOpsAlert({ requestId: req.requestId, method: req.method, path: req.path, status, code });
  }
  const safeMessage = error.code === 'EMAIL_NOT_CONFIGURED'
    ? error.message
    : error.code === 'EMAIL_DELIVERY_FAILED'
      ? 'Resend could not deliver the email. Check that the sender is verified and review the Resend email logs.'
    : status >= 500 ? 'Something went wrong. Please try again.' : error.message;
  res.status(status).json({ error: safeMessage, ...(error.code ? { code: error.code } : {}), requestId: req.requestId });
});

export default app;
