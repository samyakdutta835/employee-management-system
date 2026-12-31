import { Router } from 'express';
import { prisma } from '../config/prisma.js';
import { requireAuth, requirePermission, requireRole } from '../middleware/auth.js';
import { asyncHandler, HttpError } from '../utils/http.js';
import { branchScope } from '../utils/branchScope.js';

const router = Router();
const ACCOUNT_STATUSES = ['PENDING', 'ACTIVE', 'REJECTED', 'SUSPENDED'];
const USER_ROLES = ['PROPRIETOR', 'SENIOR_STAFF', 'EMPLOYEE'];
const MANAGER_FIELDS = new Set(['firstName', 'lastName', 'phone', 'jobTitle', 'employeeCode', 'dutyStart', 'dutyBreakStart']);
const SELF_FIELDS = new Set(['firstName', 'lastName', 'phone', 'jobTitle', 'gender', 'dateOfBirth']);
const EMPLOYEE_SELECT = {
  id: true,
  officeId: true,
  branchId: true,
  email: true,
  firstName: true,
  lastName: true,
  gender: true,
  dateOfBirth: true,
  retirementDate: true,
  dutyStart: true,
  dutyEnd: true,
  dutyBreakStart: true,
  dutyBreakEnd: true,
  phone: true,
  jobTitle: true,
  employeeCode: true,
  role: true,
  accountStatus: true,
  approvedAt: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  office: { select: { id: true, name: true, timeZone: true } },
  branch: { select: { id: true, code: true, name: true, address: true } },
  permissionGrants: { select: { permission: true } },
};

router.use(requireAuth);

function validateId(id) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    throw new HttpError(400, 'Employee id is invalid.');
  }
}

function employeeView(user) {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    gender: user.gender,
    dateOfBirth: user.dateOfBirth?.toISOString().slice(0, 10) ?? null,
    retirementDate: user.retirementDate?.toISOString().slice(0, 10) ?? null,
    dutyStart: user.dutyStart,
    dutyEnd: user.dutyEnd,
    dutyBreakStart: user.dutyBreakStart,
    dutyBreakEnd: user.dutyBreakEnd,
    phone: user.phone,
    jobTitle: user.jobTitle,
    employeeCode: user.employeeCode,
    role: user.role,
    accountStatus: user.accountStatus,
    approvedAt: user.approvedAt,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    permissions: user.permissionGrants?.map((grant) => grant.permission) ?? [],
    office: user.office ? { id: user.office.id, name: user.office.name, timeZone: user.office.timeZone } : undefined,
    branch: user.branch ? { id: user.branch.id, code: user.branch.code, name: user.branch.name, address: user.branch.address } : undefined,
  };
}

function getPatch(body, allowedFields) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Provide employee profile fields.');
  const keys = Object.keys(body);
  const forbidden = keys.filter((key) => !allowedFields.has(key));
  if (forbidden.length) throw new HttpError(400, `These fields cannot be changed here: ${forbidden.join(', ')}.`);
  if (!keys.length) throw new HttpError(400, 'Choose at least one profile field to update.');

  const data = {};
  for (const key of keys) {
    const value = body[key];
    if (key === 'phone' && (value === null || value === '')) {
      data.phone = null;
      continue;
    }
    if (key === 'dutyBreakStart' && (value === null || value === '')) {
      data.dutyBreakStart = null;
      continue;
    }
    if ((key === 'jobTitle' || key === 'employeeCode') && (value === null || value === '')) {
      data[key] = null;
      continue;
    }
    if (typeof value !== 'string') throw new HttpError(400, `${key} must be text.`);
    const normalized = value.trim();
    if (['firstName', 'lastName'].includes(key) && !normalized) throw new HttpError(400, `${key} cannot be empty.`);
    if (key === 'gender' && !['WOMAN', 'MAN', 'NON_BINARY', 'SELF_DESCRIBED', 'PREFER_NOT_TO_SAY'].includes(normalized)) throw new HttpError(400, 'Choose a valid gender option.');
    if (key === 'dateOfBirth') {
      const date = /^\d{4}-\d{2}-\d{2}$/.test(normalized) ? new Date(`${normalized}T00:00:00.000Z`) : null;
      if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== normalized || date >= new Date(new Date().toISOString().slice(0, 10))) throw new HttpError(400, 'Enter a valid date of birth in the past.');
      data.dateOfBirth = date;
      continue;
    }
    const limits = { firstName: 80, lastName: 80, phone: 32, jobTitle: 100, employeeCode: 32, gender: 24 };
    if (normalized.length > limits[key]) throw new HttpError(400, `${key} is too long.`);
    data[key] = key === 'employeeCode' ? normalized.toUpperCase() || null : normalized || null;
  }
  return data;
}

function parsePositiveInt(value, fallback, max) {
  if (value === undefined) return fallback;
  if (!/^\d+$/.test(value)) throw new HttpError(400, 'Page and pageSize must be positive whole numbers.');
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) throw new HttpError(400, `Choose a value between 1 and ${max}.`);
  return parsed;
}

router.get('/me', asyncHandler(async (req, res) => {
  const user = await prisma.user.findFirst({
    where: { id: req.auth.user.id, officeId: req.auth.user.officeId, ...branchScope(req.auth.user) },
    select: EMPLOYEE_SELECT,
  });
  if (!user) throw new HttpError(404, 'Your employee profile was not found.');
  res.setHeader('Cache-Control', 'no-store');
  res.json({ employee: employeeView(user) });
}));

// Export only the signed-in person's data. Explicit selections exclude credentials,
// session tokens, MFA secrets and other people's records.
router.get('/me/export', asyncHandler(async (req, res) => {
  const userId = req.auth.user.id;
  const limit = 5000;
  const [user, attendance, leave, payslips, notifications] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: EMPLOYEE_SELECT }),
    prisma.attendance.findMany({ where: { userId }, orderBy: { workDate: 'desc' }, take: limit + 1, select: { workDate: true, checkInAt: true, checkOutAt: true, breakStartedAt: true, breakEndedAt: true } }),
    prisma.leaveRequest.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: limit + 1, select: { type: true, status: true, startDate: true, endDate: true, days: true, reason: true, reviewNotes: true, createdAt: true } }),
    prisma.payrollEntry.findMany({ where: { userId, payrollRun: { status: { in: ['FINALIZED', 'PAID'] } } }, orderBy: { createdAt: 'desc' }, take: limit + 1, select: { monthlyBase: true, grossEarnings: true, totalDeductions: true, netPay: true, payrollRun: { select: { periodStart: true, periodEnd: true, currency: true } }, items: { select: { kind: true, name: true, amount: true } } } }),
    prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: limit + 1, select: { type: true, title: true, message: true, createdAt: true, readAt: true } }),
  ]);
  if (!user) throw new HttpError(404, 'Your employee profile was not found.');
  const records = { attendance, leave, payslips, notifications };
  const truncated = Object.fromEntries(Object.entries(records).map(([key, rows]) => [key, rows.length > limit]));
  const data = { exportedAt: new Date().toISOString(), profile: employeeView(user), truncated };
  for (const [key, rows] of Object.entries(records)) data[key] = rows.slice(0, limit);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Disposition', 'attachment; filename="sctc-personal-data.json"');
  res.json(data);
}));

router.patch('/me', asyncHandler(async (req, res) => {
  const data = getPatch(req.body, SELF_FIELDS);
  const updated = await prisma.$transaction(async (tx) => {
    if (data.dateOfBirth && req.auth.user.approvedAt) {
      const retirementDate = new Date(data.dateOfBirth);
      retirementDate.setUTCFullYear(retirementDate.getUTCFullYear() + 60);
      data.retirementDate = retirementDate;
    }
    const user = await tx.user.update({
      where: { id: req.auth.user.id },
      data,
      select: EMPLOYEE_SELECT,
    });
    await tx.auditLog.create({
      data: {
        actorId: req.auth.user.id,
        action: 'EMPLOYEE_SELF_PROFILE_UPDATED',
        targetType: 'User',
        targetId: user.id,
        details: { changedFields: Object.keys(data) },
      },
    });
    return user;
  });
  res.json({ employee: employeeView(updated) });
}));

router.get('/', requirePermission('MANAGE_EMPLOYEES'), asyncHandler(async (req, res) => {
  const page = parsePositiveInt(req.query.page, 1, 1_000_000);
  const pageSize = parsePositiveInt(req.query.pageSize, 10, 100);
  const search = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (search.length > 100) throw new HttpError(400, 'Search must be 100 characters or fewer.');
  const status = req.query.status;
  const role = req.query.role;
  if (status && !ACCOUNT_STATUSES.includes(status)) throw new HttpError(400, 'Account status filter is invalid.');
  if (role && !USER_ROLES.includes(role)) throw new HttpError(400, 'Role filter is invalid.');

  const where = { officeId: req.auth.user.officeId, ...branchScope(req.auth.user, req.query.branchId) };
  if (status) where.accountStatus = status;
  if (role) where.role = role;
  if (search) {
    where.OR = [
      { firstName: { contains: search, mode: 'insensitive' } },
      { lastName: { contains: search, mode: 'insensitive' } },
      { email: { contains: search, mode: 'insensitive' } },
      { employeeCode: { contains: search, mode: 'insensitive' } },
      { jobTitle: { contains: search, mode: 'insensitive' } },
    ];
  }

  const [total, employees] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      select: EMPLOYEE_SELECT,
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { email: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    employees: employees.map(employeeView),
    pagination: { page, pageSize, total, pageCount: Math.ceil(total / pageSize) },
  });
}));

router.get('/:id', requirePermission('MANAGE_EMPLOYEES'), asyncHandler(async (req, res) => {
  validateId(req.params.id);
  const employee = await prisma.user.findFirst({
    where: { id: req.params.id, officeId: req.auth.user.officeId, ...branchScope(req.auth.user) },
    select: EMPLOYEE_SELECT,
  });
  if (!employee) throw new HttpError(404, 'Employee was not found.');
  res.setHeader('Cache-Control', 'no-store');
  res.json({ employee: employeeView(employee) });
}));

router.patch('/:id', requirePermission('MANAGE_EMPLOYEES'), asyncHandler(async (req, res) => {
  validateId(req.params.id);
  const scheduleFields = ['dutyStart', 'dutyBreakStart'];
  if (scheduleFields.some((field) => Object.hasOwn(req.body ?? {}, field)) && req.auth.user.role !== 'PROPRIETOR') throw new HttpError(403, 'Only the proprietor can change employee duty schedules.', 'FORBIDDEN');
  const data = getPatch(req.body, MANAGER_FIELDS);
  if (scheduleFields.some((field) => Object.hasOwn(req.body ?? {}, field))) {
    const start = req.body.dutyStart;
    const breakStart = req.body.dutyBreakStart || null;
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(start ?? '')) throw new HttpError(400, 'Choose a valid shift start time.');
    const startMinutes = Number(start.slice(0, 2)) * 60 + Number(start.slice(3));
    if (startMinutes + (breakStart ? 720 : 600) > 1440) throw new HttpError(400, 'Duty schedules must finish before midnight.');
    let endMinutes = startMinutes + 600;
    let breakEnd = null;
    if (breakStart) {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(breakStart)) throw new HttpError(400, 'Choose a valid break start time.');
      const breakMinutes = Number(breakStart.slice(0, 2)) * 60 + Number(breakStart.slice(3));
      if (breakMinutes < startMinutes + 60 || breakMinutes + 120 > startMinutes + 720) throw new HttpError(400, 'The two-hour break must fall inside the 12-hour shift, with at least one duty hour before it.');
      breakEnd = `${String(Math.floor((breakMinutes + 120) / 60)).padStart(2, '0')}:${String((breakMinutes + 120) % 60).padStart(2, '0')}`;
      endMinutes += 120;
    }
    data.dutyStart = start;
    data.dutyEnd = `${String(Math.floor(endMinutes / 60)).padStart(2, '0')}:${String(endMinutes % 60).padStart(2, '0')}`;
    data.dutyBreakStart = breakStart;
    data.dutyBreakEnd = breakEnd;
  }
  const existing = await prisma.user.findFirst({
    where: { id: req.params.id, officeId: req.auth.user.officeId, ...branchScope(req.auth.user) },
    select: { id: true, role: true },
  });
  if (!existing) throw new HttpError(404, 'Employee was not found.');
  if (existing.role === 'PROPRIETOR' && req.auth.user.role !== 'PROPRIETOR') {
    throw new HttpError(403, 'Senior staff cannot edit the proprietor profile.', 'FORBIDDEN');
  }

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const employee = await tx.user.update({ where: { id: existing.id }, data, select: EMPLOYEE_SELECT });
      await tx.auditLog.create({
        data: {
          actorId: req.auth.user.id,
          action: 'EMPLOYEE_PROFILE_UPDATED',
          targetType: 'User',
          targetId: employee.id,
          details: { changedFields: Object.keys(data) },
        },
      });
      return employee;
    });
    res.json({ employee: employeeView(updated) });
  } catch (error) {
    if (error.code === 'P2002') throw new HttpError(409, 'That employee code is already in use.', 'EMPLOYEE_CODE_IN_USE');
    throw error;
  }
}));

router.patch('/:id/status', requireRole('PROPRIETOR'), asyncHandler(async (req, res) => {
  validateId(req.params.id);
  const { accountStatus } = req.body ?? {};
  if (!['ACTIVE', 'SUSPENDED'].includes(accountStatus)) throw new HttpError(400, 'Choose active or suspended status.');
  if (req.params.id === req.auth.user.id) throw new HttpError(400, 'You cannot suspend your own account.');

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.user.findFirst({
      where: { id: req.params.id, officeId: req.auth.user.officeId, ...branchScope(req.auth.user) },
      select: { id: true, role: true, accountStatus: true },
    });
    if (!existing || existing.role === 'PROPRIETOR' || !['ACTIVE', 'SUSPENDED'].includes(existing.accountStatus)) {
      throw new HttpError(404, 'An active employee or senior staff account was not found.');
    }
    if (existing.accountStatus !== accountStatus) {
      await tx.user.update({ where: { id: existing.id }, data: { accountStatus } });
      await tx.auditLog.create({
        data: {
          actorId: req.auth.user.id,
          action: accountStatus === 'SUSPENDED' ? 'EMPLOYEE_ACCOUNT_SUSPENDED' : 'EMPLOYEE_ACCOUNT_REACTIVATED',
          targetType: 'User',
          targetId: existing.id,
          details: { previousStatus: existing.accountStatus, accountStatus },
        },
      });
    }
    return tx.user.findUnique({ where: { id: existing.id }, select: EMPLOYEE_SELECT });
  });
  res.json({ employee: employeeView(result) });
}));

export default router;
