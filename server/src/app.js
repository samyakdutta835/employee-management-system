import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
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
import { HttpError } from './utils/http.js';

const app = express();
const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(helmet());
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
app.use(morgan('dev'));

app.use((req, _res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && req.headers.origin && !allowedOrigins.includes(req.headers.origin)) {
    return next(new HttpError(403, 'This request origin is not allowed.', 'ORIGIN_NOT_ALLOWED'));
  }
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', message: 'SCTC API is running' });
});

app.use('/api/auth', authRoutes);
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

app.use((_req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

app.use((error, _req, res, _next) => {
  if (error instanceof SyntaxError && 'body' in error) {
    return res.status(400).json({ error: 'Request body must contain valid JSON.' });
  }
  const status = Number.isInteger(error.status) ? error.status : 500;
  if (status >= 500) console.error('API request failed:', { name: error.name, code: error.code });
  const safeMessage = error.code === 'EMAIL_NOT_CONFIGURED'
    ? error.message
    : error.code === 'EMAIL_DELIVERY_FAILED'
      ? 'Resend could not deliver the email. Check that the sender is verified and review the Resend email logs.'
    : status >= 500 ? 'Something went wrong. Please try again.' : error.message;
  res.status(status).json({ error: safeMessage, ...(error.code ? { code: error.code } : {}) });
});

export default app;
