import { Prisma } from '@prisma/client';
import { Router } from 'express';
import { prisma } from '../config/prisma.js';
import { requireAuth, requirePermission, requireRole } from '../middleware/auth.js';
import { asyncHandler, HttpError } from '../utils/http.js';
import { createPayslipPdf } from '../utils/payslipPdf.js';

const router = Router();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MONEY = /^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/;
const COMPONENT_NAME = /^[^\s].{0,78}[^\s]$|^[^\s]$/;
const manager = requirePermission('MANAGE_PAYROLL');

router.use(requireAuth);

function validId(value, label) {
  if (typeof value !== 'string' || !UUID.test(value)) throw new HttpError(400, `${label} is invalid.`);
}

function parseMoney(value, label, { allowZero = false } = {}) {
  const text = typeof value === 'number' ? String(value) : value;
  if (typeof text !== 'string' || !MONEY.test(text)) throw new HttpError(400, `${label} must be a non-negative INR amount with up to two decimal places.`);
  const amount = new Prisma.Decimal(text);
  if (!allowZero && amount.lte(0)) throw new HttpError(400, `${label} must be greater than zero.`);
  return amount;
}

function parseComponents(value, monthlyBase) {
  if (!Array.isArray(value) || value.length > 20) throw new HttpError(400, 'Provide up to 20 recurring pay components.');
  const seen = new Set();
  return value.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item) || Object.keys(item).some((key) => !['kind', 'name', 'amount', 'percentage'].includes(key))) {
      throw new HttpError(400, `Recurring component ${index + 1} is invalid.`);
    }
    if (!['EARNING', 'DEDUCTION'].includes(item.kind)) throw new HttpError(400, `Recurring component ${index + 1} must be an earning or deduction.`);
    if (typeof item.name !== 'string' || item.name.trim().length > 80 || !COMPONENT_NAME.test(item.name.trim())) {
      throw new HttpError(400, `Recurring component ${index + 1} needs a name of 1–80 characters.`);
    }
    const name = item.name.trim();
    const key = `${item.kind}:${name.toLocaleLowerCase('en-IN')}`;
    if (seen.has(key)) throw new HttpError(400, 'Recurring component names must be unique within each type.');
    seen.add(key);
    const percentage = item.percentage == null || item.percentage === '' ? null : parseMoney(item.percentage, `${name} percentage`, { allowZero: true });
    if (percentage && percentage.gt(100)) throw new HttpError(400, `${name} percentage cannot exceed 100%.`);
    const amount = percentage == null
      ? parseMoney(item.amount, `${name} amount`)
      : monthlyBase.mul(percentage).div(100).toDecimalPlaces(2);
    return { kind: item.kind, name, amount, percentage, sortOrder: index };
  });
}

function sumByKind(items, kind) {
  return items.filter((item) => item.kind === kind).reduce((total, item) => total.plus(item.amount), new Prisma.Decimal(0));
}

function assertNonNegativeNet(items) {
  if (sumByKind(items, 'EARNING').minus(sumByKind(items, 'DEDUCTION')).lt(0)) {
    throw new HttpError(400, 'Deductions cannot exceed gross earnings.');
  }
}

function amountText(value) {
  return new Prisma.Decimal(value).toFixed(2);
}

function serializeEntry(entry) {
  const earnings = sumByKind(entry.items, 'EARNING');
  const deductions = sumByKind(entry.items, 'DEDUCTION');
  return {
    id: entry.id,
    employee: { id: entry.userId, name: entry.employeeName, employeeCode: entry.employeeCode },
    monthlyBase: amountText(entry.monthlyBase),
    grossEarnings: amountText(earnings),
    totalDeductions: amountText(deductions),
    netPay: amountText(earnings.minus(deductions)),
    payment: { status: entry.paymentStatus ?? 'PENDING', reference: entry.paymentReference ?? null, recordedAt: entry.paymentRecordedAt?.toISOString() ?? null },
    items: entry.items.map((item) => ({
      id: item.id,
      kind: item.kind,
      source: item.source,
      name: item.name,
      amount: amountText(item.amount),
      sortOrder: item.sortOrder,
    })),
  };
}

function serializeRun(run, includeEntries = true) {
  return {
    id: run.id,
    branch: { id: run.branch.id, code: run.branch.code, name: run.branch.name },
    periodStart: run.periodStart.toISOString().slice(0, 10),
    periodEnd: run.periodEnd.toISOString().slice(0, 10),
    currency: run.currency.trim(),
    status: run.status,
    createdBy: run.createdBy ? { id: run.createdBy.id, name: `${run.createdBy.firstName} ${run.createdBy.lastName}`.trim() } : undefined,
    approvedBy: run.approvedBy ? { id: run.approvedBy.id, name: `${run.approvedBy.firstName} ${run.approvedBy.lastName}`.trim() } : null,
    approvedAt: run.approvedAt?.toISOString() ?? null,
    finalizedAt: run.finalizedAt?.toISOString() ?? null,
    paidAt: run.paidAt?.toISOString() ?? null,
    createdAt: run.createdAt.toISOString(),
    entries: includeEntries ? run.entries.map(serializeEntry) : undefined,
  };
}

const runInclude = {
  branch: { select: { id: true, code: true, name: true } },
  createdBy: { select: { id: true, firstName: true, lastName: true } },
  approvedBy: { select: { id: true, firstName: true, lastName: true } },
  entries: { include: { items: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] } }, orderBy: { employeeName: 'asc' } },
};

function monthlyPeriod(value) {
  if (typeof value !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) throw new HttpError(400, 'Payroll period must use YYYY-MM format.');
  const [year, month] = value.split('-').map(Number);
  if (year < 2000 || year > 2100) throw new HttpError(400, 'Payroll year must be between 2000 and 2100.');
  return {
    periodStart: new Date(Date.UTC(year, month - 1, 1)),
    periodEnd: new Date(Date.UTC(year, month, 0)),
  };
}

function managerRunWhere(user, branchId) {
  const where = { officeId: user.officeId };
  if (user.role !== 'PROPRIETOR') where.branchId = user.branchId;
  else if (branchId) where.branchId = branchId;
  return where;
}

async function ensureManagerBranch(user, branchId) {
  if (user.role !== 'PROPRIETOR') {
    if (branchId && branchId !== user.branchId) throw new HttpError(404, 'Branch was not found.');
    return user.branchId;
  }
  if (branchId) {
    const branch = await prisma.branch.findFirst({ where: { id: branchId, officeId: user.officeId, isActive: true }, select: { id: true } });
    if (!branch) throw new HttpError(400, 'Choose an active branch in your office.');
    return branch.id;
  }
  const branch = await prisma.branch.findFirst({ where: { officeId: user.officeId, isDefault: true, isActive: true }, select: { id: true } });
  if (!branch) throw new HttpError(409, 'Set an active default branch before managing payroll.');
  return branch.id;
}

async function getVisibleRun(user, runId) {
  const run = await prisma.payrollRun.findFirst({ where: { id: runId, ...managerRunWhere(user) }, include: runInclude });
  if (!run) throw new HttpError(404, 'Payroll run was not found.');
  return run;
}

async function findOwnerPayslip(officeId, entryId) {
  return prisma.payrollEntry.findFirst({
    where: {
      id: entryId,
      user: { officeId, role: { not: 'PROPRIETOR' } },
      payrollRun: { officeId, status: { in: ['FINALIZED', 'PAID'] } },
    },
    include: {
      items: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
      user: { select: { id: true, firstName: true, lastName: true, email: true, employeeCode: true } },
      payrollRun: { include: { branch: { select: { id: true, code: true, name: true } } } },
    },
  });
}

function serializeOwnerPayslip(entry) {
  return {
    ...serializeEntry(entry),
    employee: {
      id: entry.user.id,
      firstName: entry.user.firstName,
      lastName: entry.user.lastName,
      name: `${entry.user.firstName} ${entry.user.lastName}`.trim(),
      email: entry.user.email,
      employeeCode: entry.user.employeeCode,
    },
    periodStart: entry.payrollRun.periodStart.toISOString().slice(0, 10),
    periodEnd: entry.payrollRun.periodEnd.toISOString().slice(0, 10),
    status: entry.payrollRun.status,
    paidAt: entry.payrollRun.paidAt?.toISOString() ?? null,
    branch: entry.payrollRun.branch,
  };
}

function sendPayslipPdf(res, entry) {
  const pdf = createPayslipPdf({
    ...entry,
    periodStart: entry.payrollRun.periodStart,
    periodEnd: entry.payrollRun.periodEnd,
    status: entry.payrollRun.status,
    branch: entry.payrollRun.branch,
    employee: entry.user,
  });
  const employeeSlug = `${entry.user.firstName}-${entry.user.lastName}`.normalize('NFKD').replace(/[^a-zA-Z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'employee';
  const period = entry.payrollRun.periodStart.toISOString().slice(0, 7);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="sctc-payslip-${employeeSlug}-${period}.pdf"`);
  res.send(pdf);
}

function profileInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Provide compensation details.');
  const invalid = Object.keys(body).filter((key) => !['monthlyBase', 'components'].includes(key));
  if (invalid.length) throw new HttpError(400, `These compensation fields cannot be changed: ${invalid.join(', ')}.`);
  if (!Object.hasOwn(body, 'monthlyBase') || !Object.hasOwn(body, 'components')) throw new HttpError(400, 'Provide a monthly base salary and recurring components.');
  const monthlyBase = parseMoney(body.monthlyBase, 'Monthly base salary');
  const components = parseComponents(body.components, monthlyBase);
  assertNonNegativeNet([{ kind: 'EARNING', amount: monthlyBase }, ...components]);
  return { monthlyBase, components };
}

function entryFromEmployee(employee) {
  const profile = employee.payrollProfile;
  const items = [
    { kind: 'EARNING', source: 'BASE', name: 'Base salary', amount: profile.monthlyBase, sortOrder: 0 },
    ...profile.components.map((item, index) => ({ kind: item.kind, source: 'RECURRING', name: item.name, amount: item.percentage == null ? item.amount : profile.monthlyBase.mul(item.percentage).div(100).toDecimalPlaces(2), sortOrder: index + 1 })),
  ];
  assertNonNegativeNet(items);
  const grossEarnings = sumByKind(items, 'EARNING');
  const totalDeductions = sumByKind(items, 'DEDUCTION');
  return {
    userId: employee.id,
    employeeName: `${employee.firstName} ${employee.lastName}`.trim(),
    employeeCode: employee.employeeCode,
    monthlyBase: profile.monthlyBase,
    grossEarnings,
    totalDeductions,
    netPay: grossEarnings.minus(totalDeductions),
    items: { create: items },
  };
}

router.get('/me/slips', asyncHandler(async (req, res) => {
  if (req.auth.user.role === 'PROPRIETOR') return res.json({ slips: [] });
  const entries = await prisma.payrollEntry.findMany({
    where: { userId: req.auth.user.id, payrollRun: { officeId: req.auth.user.officeId, status: { in: ['FINALIZED', 'PAID'] } } },
    include: { items: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }, payrollRun: { include: { branch: { select: { code: true, name: true } } } } },
    orderBy: [{ payrollRun: { periodStart: 'desc' } }],
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ slips: entries.map((entry) => ({
    ...serializeEntry(entry),
    periodStart: entry.payrollRun.periodStart.toISOString().slice(0, 10),
    periodEnd: entry.payrollRun.periodEnd.toISOString().slice(0, 10),
    status: entry.payrollRun.status,
    paidAt: entry.payrollRun.paidAt?.toISOString() ?? null,
    branch: entry.payrollRun.branch,
  })) });
}));

router.get('/me/slips/:entryId', asyncHandler(async (req, res) => {
  validId(req.params.entryId, 'Payslip id');
  if (req.auth.user.role === 'PROPRIETOR') throw new HttpError(404, 'Payslip was not found.');
  const entry = await prisma.payrollEntry.findFirst({
    where: { id: req.params.entryId, userId: req.auth.user.id, payrollRun: { officeId: req.auth.user.officeId, status: { in: ['FINALIZED', 'PAID'] } } },
    include: { items: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }, payrollRun: { include: { branch: { select: { code: true, name: true } } } } },
  });
  if (!entry) throw new HttpError(404, 'Payslip was not found.');
  res.setHeader('Cache-Control', 'no-store');
  res.json({ slip: {
    ...serializeEntry(entry),
    periodStart: entry.payrollRun.periodStart.toISOString().slice(0, 10),
    periodEnd: entry.payrollRun.periodEnd.toISOString().slice(0, 10),
    status: entry.payrollRun.status,
    paidAt: entry.payrollRun.paidAt?.toISOString() ?? null,
    branch: entry.payrollRun.branch,
  } });
}));

router.get('/me/slips/:entryId/pdf', asyncHandler(async (req, res) => {
  validId(req.params.entryId, 'Payslip id');
  if (req.auth.user.role === 'PROPRIETOR') throw new HttpError(404, 'Payslip was not found.');
  const entry = await prisma.payrollEntry.findFirst({
    where: { id: req.params.entryId, userId: req.auth.user.id, payrollRun: { officeId: req.auth.user.officeId, status: { in: ['FINALIZED', 'PAID'] } } },
    include: {
      items: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
      user: { select: { id: true, firstName: true, lastName: true, email: true, employeeCode: true } },
      payrollRun: { include: { branch: { select: { id: true, code: true, name: true } } } },
    },
  });
  if (!entry) throw new HttpError(404, 'Payslip was not found.');
  sendPayslipPdf(res, entry);
}));

router.get('/admin/slips', requireRole('PROPRIETOR'), asyncHandler(async (req, res) => {
  const branchId = req.query.branchId;
  if (branchId) {
    validId(branchId, 'Branch id');
    const branch = await prisma.branch.findFirst({ where: { id: branchId, officeId: req.auth.user.officeId }, select: { id: true } });
    if (!branch) throw new HttpError(404, 'Branch was not found.');
  }
  const period = req.query.period ? monthlyPeriod(req.query.period) : null;
  const entries = await prisma.payrollEntry.findMany({
    where: {
      user: { officeId: req.auth.user.officeId, role: { not: 'PROPRIETOR' } },
      payrollRun: {
        officeId: req.auth.user.officeId,
        status: { in: ['FINALIZED', 'PAID'] },
        ...(branchId ? { branchId } : {}),
        ...(period ?? {}),
      },
    },
    include: {
      items: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
      user: { select: { id: true, firstName: true, lastName: true, email: true, employeeCode: true } },
      payrollRun: { include: { branch: { select: { id: true, code: true, name: true } } } },
    },
    orderBy: [{ payrollRun: { periodStart: 'desc' } }, { employeeName: 'asc' }],
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ slips: entries.map(serializeOwnerPayslip) });
}));

router.get('/admin/slips/:entryId/pdf', requireRole('PROPRIETOR'), asyncHandler(async (req, res) => {
  validId(req.params.entryId, 'Payslip id');
  const entry = await findOwnerPayslip(req.auth.user.officeId, req.params.entryId);
  if (!entry) throw new HttpError(404, 'Payslip was not found.');
  sendPayslipPdf(res, entry);
}));

router.get('/admin/slips/:entryId', requireRole('PROPRIETOR'), asyncHandler(async (req, res) => {
  validId(req.params.entryId, 'Payslip id');
  const entry = await findOwnerPayslip(req.auth.user.officeId, req.params.entryId);
  if (!entry) throw new HttpError(404, 'Payslip was not found.');
  res.setHeader('Cache-Control', 'no-store');
  res.json({ slip: serializeOwnerPayslip(entry) });
}));

router.get('/compensation', manager, asyncHandler(async (req, res) => {
  const branchId = req.query.branchId;
  if (branchId) validId(branchId, 'Branch id');
  const where = { officeId: req.auth.user.officeId, accountStatus: 'ACTIVE', role: { not: 'PROPRIETOR' } };
  if (req.auth.user.role !== 'PROPRIETOR') where.branchId = req.auth.user.branchId;
  else if (branchId) where.branchId = branchId;
  const users = await prisma.user.findMany({
    where,
    select: {
      id: true, firstName: true, lastName: true, email: true, employeeCode: true, role: true,
      branch: { select: { id: true, code: true, name: true } },
      payrollProfile: { include: { components: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] } } },
    },
    orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ employees: users.map((user) => ({
    id: user.id, firstName: user.firstName, lastName: user.lastName, email: user.email, employeeCode: user.employeeCode,
    role: user.role, branch: user.branch,
    compensation: user.payrollProfile ? {
      monthlyBase: amountText(user.payrollProfile.monthlyBase),
      components: user.payrollProfile.components.map((item) => ({ kind: item.kind, name: item.name, amount: amountText(item.amount), percentage: item.percentage == null ? null : amountText(item.percentage) })),
      updatedAt: user.payrollProfile.updatedAt.toISOString(),
    } : null,
  })) });
}));

router.put('/compensation/:userId', manager, asyncHandler(async (req, res) => {
  validId(req.params.userId, 'Employee id');
  const input = profileInput(req.body);
  const employee = await prisma.user.findFirst({
    where: {
      id: req.params.userId,
      officeId: req.auth.user.officeId,
      accountStatus: 'ACTIVE',
      role: { not: 'PROPRIETOR' },
      ...(req.auth.user.role === 'PROPRIETOR' ? {} : { branchId: req.auth.user.branchId }),
    },
    select: { id: true, branchId: true },
  });
  if (!employee) throw new HttpError(404, 'Active employee was not found.');

  const profile = await prisma.$transaction(async (tx) => {
    const previous = await tx.payrollProfile.findUnique({ where: { userId: employee.id }, include: { components: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] } } });
    const saved = await tx.payrollProfile.upsert({
      where: { userId: employee.id },
      create: { officeId: req.auth.user.officeId, userId: employee.id, monthlyBase: input.monthlyBase, createdById: req.auth.user.id },
      update: { monthlyBase: input.monthlyBase },
      select: { id: true },
    });
    if (previous) {
      await tx.payrollProfileHistory.create({ data: {
        profileId: saved.id,
        changedById: req.auth.user.id,
        snapshot: {
          monthlyBase: amountText(previous.monthlyBase),
          components: previous.components.map((item) => ({ kind: item.kind, name: item.name, amount: amountText(item.amount), percentage: item.percentage == null ? null : amountText(item.percentage) })),
          savedAt: previous.updatedAt.toISOString(),
        },
      } });
    }
    await tx.payrollProfileComponent.deleteMany({ where: { profileId: saved.id } });
    if (input.components.length) {
      await tx.payrollProfileComponent.createMany({ data: input.components.map((item) => ({ ...item, profileId: saved.id })) });
    }
    await tx.auditLog.create({ data: {
      actorId: req.auth.user.id,
      action: 'PAYROLL_COMPENSATION_UPDATED',
      targetType: 'PayrollProfile',
      targetId: saved.id,
      details: { employeeId: employee.id, branchId: employee.branchId, componentCount: input.components.length },
    } });
    return tx.payrollProfile.findUnique({ where: { id: saved.id }, include: { components: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] } } });
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ compensation: { monthlyBase: amountText(profile.monthlyBase), components: profile.components.map((item) => ({ kind: item.kind, name: item.name, amount: amountText(item.amount), percentage: item.percentage == null ? null : amountText(item.percentage) })), updatedAt: profile.updatedAt.toISOString() } });
}));

router.get('/compensation/:userId/history', manager, asyncHandler(async (req, res) => {
  validId(req.params.userId, 'Employee id');
  const profile = await prisma.payrollProfile.findFirst({
    where: { userId: req.params.userId, officeId: req.auth.user.officeId, ...(req.auth.user.role === 'PROPRIETOR' ? {} : { user: { branchId: req.auth.user.branchId } }) },
    select: { id: true, monthlyBase: true, updatedAt: true },
  });
  if (!profile) return res.json({ history: [] });
  const history = await prisma.payrollProfileHistory.findMany({ where: { profileId: profile.id }, include: { changedBy: { select: { firstName: true, lastName: true } } }, orderBy: { createdAt: 'desc' }, take: 100 });
  res.json({ history: [
    { id: `current-${profile.id}`, snapshot: { monthlyBase: amountText(profile.monthlyBase) }, createdAt: profile.updatedAt.toISOString(), changedBy: 'Current' },
    ...history.map((item) => ({ id: item.id, snapshot: item.snapshot, createdAt: item.createdAt.toISOString(), changedBy: `${item.changedBy.firstName} ${item.changedBy.lastName}`.trim() })),
  ] });
}));

router.get('/runs', manager, asyncHandler(async (req, res) => {
  const branchId = req.query.branchId;
  if (branchId) validId(branchId, 'Branch id');
  const where = managerRunWhere(req.auth.user, branchId);
  if (req.query.period) Object.assign(where, monthlyPeriod(req.query.period));
  const runs = await prisma.payrollRun.findMany({
    where,
    include: { branch: { select: { id: true, code: true, name: true } }, _count: { select: { entries: true } } },
    orderBy: [{ periodStart: 'desc' }, { createdAt: 'desc' }],
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ runs: runs.map((run) => ({ ...serializeRun({ ...run, entries: [] }, false), employeeCount: run._count.entries })) });
}));

router.get('/runs/:runId', manager, asyncHandler(async (req, res) => {
  validId(req.params.runId, 'Payroll run id');
  const run = await getVisibleRun(req.auth.user, req.params.runId);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ run: serializeRun(run) });
}));

router.post('/runs', manager, asyncHandler(async (req, res) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) || Object.keys(req.body).some((key) => !['period', 'branchId'].includes(key))) {
    throw new HttpError(400, 'Provide a pay period and branch.');
  }
  const { periodStart, periodEnd } = monthlyPeriod(req.body.period);
  const branchId = await ensureManagerBranch(req.auth.user, req.body.branchId);
  const employees = await prisma.user.findMany({
    where: { officeId: req.auth.user.officeId, branchId, accountStatus: 'ACTIVE', role: { not: 'PROPRIETOR' }, payrollProfile: { isNot: null } },
    include: { payrollProfile: { include: { components: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] } } } },
    orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
  });
  if (!employees.length) throw new HttpError(409, 'Set compensation for at least one active employee in this branch before creating payroll.');

  const entries = employees.map(entryFromEmployee);

  try {
    const run = await prisma.$transaction(async (tx) => {
      const created = await tx.payrollRun.create({
        data: {
          officeId: req.auth.user.officeId,
          branchId,
          periodStart,
          periodEnd,
          createdById: req.auth.user.id,
          entries: { create: entries },
        },
        include: runInclude,
      });
      await tx.auditLog.create({ data: { actorId: req.auth.user.id, action: 'PAYROLL_RUN_CREATED', targetType: 'PayrollRun', targetId: created.id, details: { branchId, period: req.body.period, employeeCount: entries.length } } });
      return created;
    });
    res.status(201).json({ run: serializeRun(run) });
  } catch (error) {
    if (error.code === 'P2002') throw new HttpError(409, 'A payroll run already exists for this branch and month.', 'PAYROLL_RUN_EXISTS');
    throw error;
  }
}));

router.post('/runs/:runId/entries', manager, asyncHandler(async (req, res) => {
  validId(req.params.runId, 'Payroll run id');
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) || Object.keys(req.body).some((key) => key !== 'userId')) {
    throw new HttpError(400, 'Provide an employee to add to this draft run.');
  }
  validId(req.body.userId, 'Employee id');
  const run = await getVisibleRun(req.auth.user, req.params.runId);
  if (run.status !== 'DRAFT') throw new HttpError(409, 'Only draft payroll runs can be edited.');
  const entry = await prisma.$transaction(async (tx) => {
    const locked = await tx.payrollRun.updateMany({ where: { id: run.id, status: 'DRAFT' }, data: { updatedAt: new Date() } });
    if (!locked.count) throw new HttpError(409, 'This payroll run is no longer a draft. Refresh and try again.');
    const employee = await tx.user.findFirst({
      where: { id: req.body.userId, officeId: run.officeId, branchId: run.branchId, accountStatus: 'ACTIVE', role: { not: 'PROPRIETOR' }, payrollProfile: { isNot: null } },
      include: { payrollProfile: { include: { components: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] } } } },
    });
    if (!employee) throw new HttpError(404, 'Active employee with saved compensation was not found in this branch.');
    const snapshot = entryFromEmployee(employee);
    const created = await tx.payrollEntry.create({ data: { payrollRunId: run.id, ...snapshot }, include: { items: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] } } });
    await tx.auditLog.create({ data: { actorId: req.auth.user.id, action: 'PAYROLL_EMPLOYEE_ADDED', targetType: 'PayrollEntry', targetId: created.id, details: { runId: run.id, employeeId: employee.id, branchId: run.branchId } } });
    return created;
  }).catch((error) => {
    if (error.code === 'P2002') throw new HttpError(409, 'This employee is already in the payroll run.');
    throw error;
  });
  res.status(201).json({ entry: serializeEntry(entry) });
}));

router.delete('/runs/:runId/entries/:entryId', manager, asyncHandler(async (req, res) => {
  validId(req.params.runId, 'Payroll run id');
  validId(req.params.entryId, 'Payroll entry id');
  const run = await getVisibleRun(req.auth.user, req.params.runId);
  if (run.status !== 'DRAFT') throw new HttpError(409, 'Only draft payroll runs can be edited.');
  await prisma.$transaction(async (tx) => {
    const locked = await tx.payrollRun.updateMany({ where: { id: run.id, status: 'DRAFT' }, data: { updatedAt: new Date() } });
    if (!locked.count) throw new HttpError(409, 'This payroll run is no longer a draft. Refresh and try again.');
    const entry = await tx.payrollEntry.findFirst({ where: { id: req.params.entryId, payrollRunId: run.id }, select: { id: true, userId: true } });
    if (!entry) throw new HttpError(404, 'Payroll entry was not found.');
    await tx.auditLog.create({ data: { actorId: req.auth.user.id, action: 'PAYROLL_EMPLOYEE_REMOVED', targetType: 'PayrollEntry', targetId: entry.id, details: { runId: run.id, employeeId: entry.userId, branchId: run.branchId } } });
    await tx.payrollEntry.delete({ where: { id: entry.id } });
  });
  res.status(204).end();
}));

router.delete('/runs/:runId', manager, asyncHandler(async (req, res) => {
  validId(req.params.runId, 'Payroll run id');
  const run = await getVisibleRun(req.auth.user, req.params.runId);
  if (run.status !== 'DRAFT') throw new HttpError(409, 'Only draft payroll runs can be deleted.');
  await prisma.$transaction(async (tx) => {
    const locked = await tx.payrollRun.updateMany({ where: { id: run.id, status: 'DRAFT' }, data: { updatedAt: new Date() } });
    if (!locked.count) throw new HttpError(409, 'This payroll run is no longer a draft. Refresh and try again.');
    await tx.auditLog.create({ data: { actorId: req.auth.user.id, action: 'PAYROLL_DRAFT_RUN_DELETED', targetType: 'PayrollRun', targetId: run.id, details: { branchId: run.branchId, periodStart: run.periodStart.toISOString().slice(0, 10), employeeCount: run.entries.length } } });
    await tx.payrollRun.delete({ where: { id: run.id } });
  });
  res.status(204).end();
}));

router.post('/runs/:runId/entries/:entryId/items', manager, asyncHandler(async (req, res) => {
  validId(req.params.runId, 'Payroll run id');
  validId(req.params.entryId, 'Payroll entry id');
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) || Object.keys(req.body).some((key) => !['kind', 'name', 'amount'].includes(key))) {
    throw new HttpError(400, 'Provide an adjustment type, name, and amount.');
  }
  if (!['EARNING', 'DEDUCTION'].includes(req.body.kind)) throw new HttpError(400, 'Adjustment must be an earning or deduction.');
  if (typeof req.body.name !== 'string' || req.body.name.trim().length > 80 || !COMPONENT_NAME.test(req.body.name.trim())) throw new HttpError(400, 'Adjustment name must be 1–80 characters.');
  const amount = parseMoney(req.body.amount, 'Adjustment amount');
  const run = await getVisibleRun(req.auth.user, req.params.runId);
  if (run.status !== 'DRAFT') throw new HttpError(409, 'Only draft payroll runs can be edited.');
  const updated = await prisma.$transaction(async (tx) => {
    const locked = await tx.payrollRun.updateMany({ where: { id: run.id, status: 'DRAFT' }, data: { updatedAt: new Date() } });
    if (!locked.count) throw new HttpError(409, 'This payroll run is no longer a draft. Refresh and try again.');
    const entry = await tx.payrollEntry.findFirst({ where: { id: req.params.entryId, payrollRunId: run.id }, include: { items: true } });
    if (!entry) throw new HttpError(404, 'Payroll entry was not found.');
    assertNonNegativeNet([...entry.items, { kind: req.body.kind, amount }]);
    await tx.payrollEntryItem.create({ data: { entryId: entry.id, kind: req.body.kind, source: 'ADJUSTMENT', name: req.body.name.trim(), amount, sortOrder: entry.items.length } });
    const allItems = await tx.payrollEntryItem.findMany({ where: { entryId: entry.id } });
    const grossEarnings = sumByKind(allItems, 'EARNING');
    const totalDeductions = sumByKind(allItems, 'DEDUCTION');
    const changed = await tx.payrollEntry.update({ where: { id: entry.id }, data: { grossEarnings, totalDeductions, netPay: grossEarnings.minus(totalDeductions) }, include: { items: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] } } });
    await tx.auditLog.create({ data: { actorId: req.auth.user.id, action: 'PAYROLL_ADJUSTMENT_ADDED', targetType: 'PayrollEntry', targetId: entry.id, details: { kind: req.body.kind, name: req.body.name.trim(), branchId: run.branch.id } } });
    return changed;
  });
  res.json({ entry: serializeEntry(updated) });
}));

router.delete('/runs/:runId/entries/:entryId/items/:itemId', manager, asyncHandler(async (req, res) => {
  validId(req.params.runId, 'Payroll run id');
  validId(req.params.entryId, 'Payroll entry id');
  validId(req.params.itemId, 'Payroll item id');
  const run = await getVisibleRun(req.auth.user, req.params.runId);
  if (run.status !== 'DRAFT') throw new HttpError(409, 'Only draft payroll runs can be edited.');
  const updated = await prisma.$transaction(async (tx) => {
    const locked = await tx.payrollRun.updateMany({ where: { id: run.id, status: 'DRAFT' }, data: { updatedAt: new Date() } });
    if (!locked.count) throw new HttpError(409, 'This payroll run is no longer a draft. Refresh and try again.');
    const entry = await tx.payrollEntry.findFirst({ where: { id: req.params.entryId, payrollRunId: run.id }, include: { items: true } });
    const item = entry?.items.find((candidate) => candidate.id === req.params.itemId);
    if (!entry || !item || item.source !== 'ADJUSTMENT') throw new HttpError(404, 'Payroll adjustment was not found.');
    assertNonNegativeNet(entry.items.filter((candidate) => candidate.id !== item.id));
    await tx.payrollEntryItem.delete({ where: { id: item.id } });
    const allItems = await tx.payrollEntryItem.findMany({ where: { entryId: entry.id } });
    const grossEarnings = sumByKind(allItems, 'EARNING');
    const totalDeductions = sumByKind(allItems, 'DEDUCTION');
    const changed = await tx.payrollEntry.update({ where: { id: entry.id }, data: { grossEarnings, totalDeductions, netPay: grossEarnings.minus(totalDeductions) }, include: { items: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] } } });
    await tx.auditLog.create({ data: { actorId: req.auth.user.id, action: 'PAYROLL_ADJUSTMENT_REMOVED', targetType: 'PayrollEntry', targetId: entry.id, details: { branchId: run.branch.id } } });
    return changed;
  });
  res.json({ entry: serializeEntry(updated) });
}));

router.put('/runs/:runId/entries/:entryId/items/:itemId', manager, asyncHandler(async (req, res) => {
  validId(req.params.runId, 'Payroll run id');
  validId(req.params.entryId, 'Payroll entry id');
  validId(req.params.itemId, 'Payroll item id');
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) || Object.keys(req.body).some((key) => !['kind', 'name', 'amount'].includes(key))) {
    throw new HttpError(400, 'Provide the updated pay component type, name, and amount.');
  }
  if (!['EARNING', 'DEDUCTION'].includes(req.body.kind)) throw new HttpError(400, 'Pay component must be an earning or deduction.');
  if (typeof req.body.name !== 'string' || req.body.name.trim().length > 80 || !COMPONENT_NAME.test(req.body.name.trim())) throw new HttpError(400, 'Pay component name must be 1–80 characters.');
  const amount = parseMoney(req.body.amount, 'Pay component amount');
  const run = await getVisibleRun(req.auth.user, req.params.runId);
  if (run.status !== 'DRAFT') throw new HttpError(409, 'Reopen the payroll run before editing its pay components.');
  const updated = await prisma.$transaction(async (tx) => {
    const locked = await tx.payrollRun.updateMany({ where: { id: run.id, status: 'DRAFT' }, data: { updatedAt: new Date() } });
    if (!locked.count) throw new HttpError(409, 'This payroll run is no longer a draft. Refresh and try again.');
    const entry = await tx.payrollEntry.findFirst({ where: { id: req.params.entryId, payrollRunId: run.id }, include: { items: true } });
    const item = entry?.items.find((candidate) => candidate.id === req.params.itemId);
    if (!entry || !item) throw new HttpError(404, 'Pay component was not found.');
    if (item.source === 'BASE' && req.body.kind !== 'EARNING') throw new HttpError(400, 'Base salary must remain an earning.');
    const proposedItems = entry.items.map((candidate) => candidate.id === item.id ? { ...candidate, kind: req.body.kind, amount } : candidate);
    assertNonNegativeNet(proposedItems);
    await tx.payrollEntryItem.update({ where: { id: item.id }, data: { kind: req.body.kind, name: req.body.name.trim(), amount } });
    const grossEarnings = sumByKind(proposedItems, 'EARNING');
    const totalDeductions = sumByKind(proposedItems, 'DEDUCTION');
    const changed = await tx.payrollEntry.update({
      where: { id: entry.id },
      data: { ...(item.source === 'BASE' ? { monthlyBase: amount } : {}), grossEarnings, totalDeductions, netPay: grossEarnings.minus(totalDeductions) },
      include: { items: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] } },
    });
    await tx.auditLog.create({ data: { actorId: req.auth.user.id, action: 'PAYROLL_COMPONENT_UPDATED', targetType: 'PayrollEntryItem', targetId: item.id, details: { runId: run.id, entryId: entry.id, source: item.source, kind: req.body.kind, name: req.body.name.trim(), amount: amount.toFixed(2), branchId: run.branchId } } });
    return changed;
  });
  res.json({ entry: serializeEntry(updated) });
}));

router.post('/runs/:runId/reopen', manager, asyncHandler(async (req, res) => {
  validId(req.params.runId, 'Payroll run id');
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) || Object.keys(req.body).length) throw new HttpError(400, 'No additional fields are accepted.');
  const run = await getVisibleRun(req.auth.user, req.params.runId);
  if (run.status !== 'FINALIZED') throw new HttpError(409, 'Only a finalized run can be reopened. Paid payroll cannot be changed; record a separate adjustment in the next run.', 'PAID_RUN_LOCKED');
  const reopened = await prisma.$transaction(async (tx) => {
    const changed = await tx.payrollRun.updateMany({
      where: { id: run.id, status: run.status },
      data: { status: 'DRAFT', approvedById: null, approvedAt: null, finalizedById: null, finalizedAt: null },
    });
    if (!changed.count) throw new HttpError(409, 'This payroll run has already changed. Refresh and try again.');
    await tx.auditLog.create({ data: { actorId: req.auth.user.id, action: 'PAYROLL_RUN_REOPENED', targetType: 'PayrollRun', targetId: run.id, details: { previousStatus: run.status, previousFinalizedAt: run.finalizedAt?.toISOString() ?? null, previousPaidAt: run.paidAt?.toISOString() ?? null, previousPaidById: run.paidById, branchId: run.branchId, periodStart: run.periodStart.toISOString().slice(0, 10), employeeCount: run.entries.length } } });
    return tx.payrollRun.findUnique({ where: { id: run.id }, include: runInclude });
  });
  res.json({ run: serializeRun(reopened) });
}));

router.post('/runs/:runId/submit', manager, asyncHandler(async (req, res) => {
  validId(req.params.runId, 'Payroll run id');
  const run = await getVisibleRun(req.auth.user, req.params.runId);
  if (run.status !== 'DRAFT') throw new HttpError(409, 'Only a draft payroll run can be submitted for approval.');
  const updated = await prisma.$transaction(async (tx) => {
    const changed = await tx.payrollRun.updateMany({ where: { id: run.id, status: 'DRAFT' }, data: { status: 'PENDING_APPROVAL' } });
    if (!changed.count) throw new HttpError(409, 'This payroll run has already changed. Refresh and try again.');
    const current = await tx.payrollRun.findUnique({ where: { id: run.id }, include: runInclude });
    if (!current?.entries.length) throw new HttpError(409, 'A payroll run needs at least one employee.');
    current.entries.forEach((entry) => assertNonNegativeNet(entry.items));
    await tx.auditLog.create({ data: { actorId: req.auth.user.id, action: 'PAYROLL_RUN_SUBMITTED', targetType: 'PayrollRun', targetId: run.id, details: { branchId: run.branchId, periodStart: run.periodStart.toISOString().slice(0, 10), employeeCount: current.entries.length } } });
    return current;
  });
  res.json({ run: serializeRun(updated) });
}));

router.post('/runs/:runId/approve', requireRole('PROPRIETOR'), asyncHandler(async (req, res) => {
  validId(req.params.runId, 'Payroll run id');
  const run = await getVisibleRun(req.auth.user, req.params.runId);
  if (run.status !== 'PENDING_APPROVAL') throw new HttpError(409, 'Only a submitted payroll run can be approved.');
  const updated = await prisma.$transaction(async (tx) => {
    const changed = await tx.payrollRun.updateMany({ where: { id: run.id, status: 'PENDING_APPROVAL' }, data: { status: 'APPROVED', approvedById: req.auth.user.id, approvedAt: new Date() } });
    if (!changed.count) throw new HttpError(409, 'This payroll run has already changed. Refresh and try again.');
    await tx.auditLog.create({ data: { actorId: req.auth.user.id, action: 'PAYROLL_RUN_APPROVED', targetType: 'PayrollRun', targetId: run.id, details: { branchId: run.branchId, periodStart: run.periodStart.toISOString().slice(0, 10), employeeCount: run.entries.length } } });
    return tx.payrollRun.findUnique({ where: { id: run.id }, include: runInclude });
  });
  res.json({ run: serializeRun(updated) });
}));

router.post('/runs/:runId/finalize', manager, asyncHandler(async (req, res) => {
  validId(req.params.runId, 'Payroll run id');
  const run = await getVisibleRun(req.auth.user, req.params.runId);
  if (run.status !== 'APPROVED') throw new HttpError(409, 'The payroll run must be approved by the proprietor before it can be finalized.', 'PAYROLL_APPROVAL_REQUIRED');
  const finalized = await prisma.$transaction(async (tx) => {
    const changed = await tx.payrollRun.updateMany({ where: { id: run.id, status: 'APPROVED' }, data: { status: 'FINALIZED', finalizedById: req.auth.user.id, finalizedAt: new Date() } });
    if (!changed.count) throw new HttpError(409, 'This payroll run has already changed. Refresh and try again.');
    const current = await tx.payrollRun.findUnique({ where: { id: run.id }, include: runInclude });
    if (!current?.entries.length) throw new HttpError(409, 'A payroll run needs at least one employee.');
    current.entries.forEach((entry) => assertNonNegativeNet(entry.items));
    await tx.auditLog.create({ data: { actorId: req.auth.user.id, action: 'PAYROLL_RUN_FINALIZED', targetType: 'PayrollRun', targetId: run.id, details: { branchId: run.branch.id, periodStart: run.periodStart.toISOString().slice(0, 10), employeeCount: current.entries.length } } });
    return current;
  });
  res.json({ run: serializeRun(finalized) });
}));

function csvCell(value) {
  const valueText = String(value ?? '');
  const safeText = /^[\s\u0000-\u001f]*[=+@-]/.test(valueText) ? `'${valueText}` : valueText;
  return `"${safeText.replaceAll('"', '""')}"`;
}

router.get('/runs/:runId/payment-advice.csv', manager, asyncHandler(async (req, res) => {
  validId(req.params.runId, 'Payroll run id');
  const run = await getVisibleRun(req.auth.user, req.params.runId);
  if (!['FINALIZED', 'PAID'].includes(run.status)) throw new HttpError(409, 'Submit and finalize the run before exporting its payment advice.');
  const lines = [
    ['Period', run.periodStart.toISOString().slice(0, 7)],
    ['Branch', run.branch.name],
    [],
    ['Employee code', 'Employee name', 'Net pay (INR)', 'Payment status', 'Payment reference'],
    ...run.entries.map((entry) => [entry.employeeCode ?? '', entry.employeeName, amountText(entry.netPay), entry.paymentStatus, entry.paymentReference ?? '']),
  ].map((row) => row.map(csvCell).join(',')).join('\r\n');
  const branchSlug = run.branch.code.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="sctc-payment-advice-${branchSlug}-${run.periodStart.toISOString().slice(0, 7)}.csv"`);
  res.send(`\uFEFF${lines}`);
}));

router.patch('/runs/:runId/entries/:entryId/payment', manager, asyncHandler(async (req, res) => {
  validId(req.params.runId, 'Payroll run id');
  validId(req.params.entryId, 'Payroll entry id');
  const allowed = ['status', 'reference'];
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) || Object.keys(req.body).some((field) => !allowed.includes(field))) throw new HttpError(400, 'Provide a payment status and optional reference.');
  if (!['PENDING', 'PAID', 'FAILED'].includes(req.body.status)) throw new HttpError(400, 'Choose pending, paid, or failed.');
  const reference = typeof req.body.reference === 'string' ? req.body.reference.trim() || null : null;
  if (reference?.length > 120) throw new HttpError(400, 'Payment reference must be 120 characters or fewer.');
  if (req.body.status === 'PAID' && !reference) throw new HttpError(400, 'Add a bank transaction or payment reference before marking this employee paid.');
  const run = await getVisibleRun(req.auth.user, req.params.runId);
  if (run.status !== 'FINALIZED') throw new HttpError(409, 'Reconciliation is available only after payroll is finalized.');
  const entry = run.entries.find((item) => item.id === req.params.entryId);
  if (!entry) throw new HttpError(404, 'Payroll entry was not found in this run.');
  const updated = await prisma.$transaction(async (tx) => {
    // Serialize reconciliation with closing the run and other payment edits.
    const locked = await tx.payrollRun.updateMany({ where: { id: run.id, status: 'FINALIZED' }, data: { updatedAt: new Date() } });
    if (!locked.count) throw new HttpError(409, 'The run has changed. Refresh and try again.');
    const changed = await tx.payrollEntry.updateMany({ where: { id: entry.id, payrollRunId: run.id, payrollRun: { status: 'FINALIZED' } }, data: { paymentStatus: req.body.status, paymentReference: reference, paymentRecordedAt: req.body.status === 'PENDING' ? null : new Date(), paymentRecordedById: req.body.status === 'PENDING' ? null : req.auth.user.id } });
    if (!changed.count) throw new HttpError(409, 'The run has changed. Refresh and try again.');
    await tx.auditLog.create({ data: { actorId: req.auth.user.id, action: 'PAYROLL_PAYMENT_RECONCILED', targetType: 'PayrollEntry', targetId: entry.id, details: { runId: run.id, status: req.body.status, hasReference: Boolean(reference), branchId: run.branch.id } } });
    return tx.payrollRun.findUnique({ where: { id: run.id }, include: runInclude });
  });
  res.json({ run: serializeRun(updated) });
}));

router.post('/runs/:runId/mark-paid', manager, asyncHandler(async (req, res) => {
  validId(req.params.runId, 'Payroll run id');
  const run = await getVisibleRun(req.auth.user, req.params.runId);
  if (run.status !== 'FINALIZED') throw new HttpError(409, 'Only finalized payroll runs can be marked paid.');
  const paid = await prisma.$transaction(async (tx) => {
    const changed = await tx.payrollRun.updateMany({ where: { id: run.id, status: 'FINALIZED' }, data: { status: 'PAID', paidById: req.auth.user.id, paidAt: new Date() } });
    if (!changed.count) throw new HttpError(409, 'This payroll run has already changed. Refresh and try again.');
    const current = await tx.payrollRun.findUnique({ where: { id: run.id }, include: runInclude });
    if (!current?.entries.length || current.entries.some((entry) => entry.paymentStatus !== 'PAID')) throw new HttpError(409, 'Record every employee payment as paid before closing this run.', 'PAYROLL_RECONCILIATION_INCOMPLETE');
    await tx.auditLog.create({ data: { actorId: req.auth.user.id, action: 'PAYROLL_RUN_MARKED_PAID', targetType: 'PayrollRun', targetId: run.id, details: { branchId: run.branch.id, periodStart: run.periodStart.toISOString().slice(0, 10), employeeCount: current.entries.length } } });
    return current;
  });
  res.json({ run: serializeRun(paid) });
}));

export default router;
