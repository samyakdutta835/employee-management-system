import { Router } from 'express';
import { prisma } from '../config/prisma.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { asyncHandler, HttpError } from '../utils/http.js';
import { notifyUsers, officeReviewers } from '../services/notifications.js';
import { branchIdForRequest, branchRelationScope } from '../utils/branchScope.js';
import { effectiveOfficeRules } from '../utils/officeRules.js';

const router = Router();
const LEAVE_TYPES = ['ANNUAL', 'SICK', 'UNPAID', 'OTHER'];
const ACTIVE_STATUSES = ['PENDING', 'APPROVED'];
const REQUEST_SELECT = {
  id: true,
  userId: true,
  type: true,
  status: true,
  startDate: true,
  endDate: true,
  reason: true,
  reviewedById: true,
  reviewedAt: true,
  reviewNotes: true,
  days: true,
  daysByYear: true,
  createdAt: true,
  updatedAt: true,
};

router.use(requireAuth, asyncHandler(async (req, _res, next) => {
  const [officeRecord, branch] = await Promise.all([
    prisma.office.findUnique({ where: { id: req.auth.user.officeId } }),
    prisma.branch.findUnique({ where: { id: req.auth.user.branchId }, select: { timeZone: true, workingDays: true, workDayStart: true, workDayEnd: true, annualLeaveDays: true, sickLeaveDays: true } }),
  ]);
  if (!officeRecord || !branch) throw new HttpError(404, 'The office leave policy was not found.');
  const office = effectiveOfficeRules(officeRecord, branch);
  req.leaveOffice = {
    timeZone: office.timeZone,
    workingDays: office.workingDays.map(Number),
    annualLeaveDays: Number(office.annualLeaveDays),
    sickLeaveDays: Number(office.sickLeaveDays),
  };
  next();
}));

function dateKey(date) {
  return date.toISOString().slice(0, 10);
}

function parseDate(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new HttpError(400, `${label} must use YYYY-MM-DD format.`);
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || dateKey(parsed) !== value) throw new HttpError(400, `${label} is not a valid calendar date.`);
  return parsed;
}

function officeToday(office) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: office.timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}

function countWorkingDays(from, to, office) {
  const selected = new Set(office.workingDays);
  let count = 0;
  for (let day = new Date(from); day <= to; day.setUTCDate(day.getUTCDate() + 1)) {
    const weekday = day.getUTCDay() || 7;
    if (selected.has(weekday) && !office.holidays?.has(dateKey(day))) count += 1;
  }
  return count;
}

function daysByYear(from, to, office) {
  const totals = new Map();
  for (let year = from.getUTCFullYear(); year <= to.getUTCFullYear(); year += 1) {
    const yearStart = new Date(Date.UTC(year, 0, 1));
    const yearEnd = new Date(Date.UTC(year, 11, 31));
    const rangeStart = from > yearStart ? from : yearStart;
    const rangeEnd = to < yearEnd ? to : yearEnd;
    totals.set(year, countWorkingDays(rangeStart, rangeEnd, office));
  }
  return totals;
}

function allowanceFor(type, office) {
  if (type === 'ANNUAL') return office.annualLeaveDays;
  if (type === 'SICK') return office.sickLeaveDays;
  return null;
}

function toRequest(record) {
  const { requester, daysByYear: _daysByYear, ...request } = record;
  return {
    ...request,
    startDate: dateKey(request.startDate),
    endDate: dateKey(request.endDate),
    days: request.days,
    ...(requester ? { employee: requester } : {}),
  };
}

async function activeRequests(tx, userId, from, to, omitId) {
  return tx.leaveRequest.findMany({
    where: {
      userId,
      status: { in: ACTIVE_STATUSES },
      startDate: { lte: to },
      endDate: { gte: from },
      ...(omitId ? { id: { not: omitId } } : {}),
    },
    select: { id: true, type: true, status: true, startDate: true, endDate: true, daysByYear: true },
  });
}

async function assertBalanceAvailable(tx, userId, candidate, office, omitId) {
  const quota = allowanceFor(candidate.type, office);
  if (quota === null) return;

  const candidateDaysByYear = candidate.daysByYear ?? Object.fromEntries(daysByYear(candidate.startDate, candidate.endDate, office));
  for (const [yearText, candidateDays] of Object.entries(candidateDaysByYear)) {
    if (!Number(candidateDays)) continue;
    const year = Number(yearText);
    const yearStart = new Date(Date.UTC(year, 0, 1));
    const yearEnd = new Date(Date.UTC(year, 11, 31));
    const existing = await activeRequests(tx, userId, yearStart, yearEnd, omitId);
    const reservedDays = existing
      .filter((request) => request.type === candidate.type)
      .reduce((total, request) => total + Number(request.daysByYear?.[yearText] ?? 0), 0);
    if (reservedDays + candidateDays > quota) {
      const label = candidate.type === 'ANNUAL' ? 'annual' : 'sick';
      throw new HttpError(409, `This request exceeds the ${year} ${label} leave balance (${quota} working days).`, 'LEAVE_BALANCE_EXCEEDED');
    }
  }
}

async function balanceForYear(userId, year, office) {
  const from = new Date(Date.UTC(year, 0, 1));
  const to = new Date(Date.UTC(year, 11, 31));
  const requests = await prisma.leaveRequest.findMany({
    where: {
      userId,
      status: { in: ACTIVE_STATUSES },
      startDate: { lte: to },
      endDate: { gte: from },
    },
    select: { type: true, status: true, daysByYear: true },
  });

  return ['ANNUAL', 'SICK'].map((type) => {
    const matching = requests.filter((request) => request.type === type);
    const days = (status) => matching
      .filter((request) => request.status === status)
      .reduce((total, request) => total + Number(request.daysByYear?.[String(year)] ?? 0), 0);
    const allowance = allowanceFor(type, office);
    const used = days('APPROVED');
    const pending = days('PENDING');
    return { type, year, allowance, used, pending, remaining: Math.max(0, allowance - used - pending) };
  });
}

async function validateRequest(body, office, officeId, branchId) {
  if (!LEAVE_TYPES.includes(body?.type)) throw new HttpError(400, 'Choose a valid leave type.');
  const startDate = parseDate(body.startDate, 'Start date');
  const endDate = parseDate(body.endDate, 'End date');
  if (endDate < startDate) throw new HttpError(400, 'The end date must be on or after the start date.');
  if ((endDate.getTime() - startDate.getTime()) / 86_400_000 > 366) throw new HttpError(400, 'A leave request cannot span more than one year.');
  const holidayRows = await prisma.officeHoliday.findMany({
    where: { officeId, date: { gte: startDate, lte: endDate }, OR: [{ branchId: null }, { branchId }] },
    select: { date: true },
  });
  office.holidays = new Set(holidayRows.map((holiday) => dateKey(holiday.date)));
  const perYear = daysByYear(startDate, endDate, office);
  const days = [...perYear.values()].reduce((total, value) => total + value, 0);
  if (!days) throw new HttpError(400, 'Choose at least one scheduled office work day.');
  if (body.reason !== undefined && (typeof body.reason !== 'string' || body.reason.length > 2000)) throw new HttpError(400, 'The reason must be 2,000 characters or fewer.');
  return { type: body.type, startDate, endDate, reason: body.reason?.trim() || null, days, daysByYear: Object.fromEntries(perYear) };
}

router.get('/me', asyncHandler(async (req, res) => {
  const year = Number(req.query.year ?? officeToday(req.leaveOffice).slice(0, 4));
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new HttpError(400, 'Choose a calendar year between 2000 and 2100.');
  const [records, total, balances] = await Promise.all([
    prisma.leaveRequest.findMany({ where: { userId: req.auth.user.id }, orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }], take: 100, select: REQUEST_SELECT }),
    prisma.leaveRequest.count({ where: { userId: req.auth.user.id } }),
    balanceForYear(req.auth.user.id, year, req.leaveOffice),
  ]);
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    requests: records.map((record) => toRequest(record)),
    balances,
    policy: { workingDays: req.leaveOffice.workingDays, timeZone: req.leaveOffice.timeZone, today: officeToday(req.leaveOffice) },
    year,
    pagination: { pageSize: 100, total, hasMore: total > records.length },
  });
}));

router.post('/requests', asyncHandler(async (req, res) => {
  const request = await validateRequest(req.body, req.leaveOffice, req.auth.user.officeId, req.auth.user.branchId);
  const { days, daysByYear: requestDaysByYear, ...requestData } = request;
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${req.auth.user.id}::uuid FOR UPDATE`;
    const conflict = await tx.leaveRequest.findFirst({
      where: {
        userId: req.auth.user.id,
        status: { in: ACTIVE_STATUSES },
        startDate: { lte: request.endDate },
        endDate: { gte: request.startDate },
      },
      select: { id: true },
    });
    if (conflict) throw new HttpError(409, 'This date range overlaps another pending or approved leave request.', 'LEAVE_DATE_CONFLICT');
    await assertBalanceAvailable(tx, req.auth.user.id, request, req.leaveOffice);
    const created = await tx.leaveRequest.create({ data: { userId: req.auth.user.id, ...requestData, days, daysByYear: requestDaysByYear }, select: REQUEST_SELECT });
    await tx.auditLog.create({
      data: {
        actorId: req.auth.user.id,
        action: 'LEAVE_REQUEST_CREATED',
        targetType: 'LeaveRequest',
        targetId: created.id,
        details: { type: created.type, startDate: dateKey(created.startDate), endDate: dateKey(created.endDate), days },
      },
    });
    const reviewers = await officeReviewers(tx, req.auth.user.officeId, 'REVIEW_LEAVE', req.auth.user.id, req.auth.user.branchId);
    await notifyUsers(tx, reviewers, {
      type: 'LEAVE_REQUESTED',
      title: 'Leave request to review',
      message: `A ${created.type.toLowerCase()} leave request is waiting for review.`,
      href: '#leave',
      entityType: 'LeaveRequest',
      entityId: created.id,
    });
    return created;
  });
  res.status(201).json({ request: toRequest(result) });
}));

router.patch('/requests/:id/cancel', asyncHandler(async (req, res) => {
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${req.auth.user.id}::uuid FOR UPDATE`;
    const update = await tx.leaveRequest.updateMany({
      where: { id: req.params.id, userId: req.auth.user.id, status: 'PENDING' },
      data: { status: 'CANCELLED' },
    });
    if (!update.count) throw new HttpError(409, 'Only your pending leave requests can be cancelled.', 'LEAVE_NOT_CANCELLABLE');
    const cancelled = await tx.leaveRequest.findUnique({ where: { id: req.params.id }, select: REQUEST_SELECT });
    await tx.auditLog.create({
      data: { actorId: req.auth.user.id, action: 'LEAVE_REQUEST_CANCELLED', targetType: 'LeaveRequest', targetId: cancelled.id, details: { type: cancelled.type } },
    });
    const reviewers = await officeReviewers(tx, req.auth.user.officeId, 'REVIEW_LEAVE', req.auth.user.id, req.auth.user.branchId);
    await notifyUsers(tx, reviewers, {
      type: 'LEAVE_CANCELLED',
      title: 'Leave request cancelled',
      message: 'A pending leave request was cancelled.',
      href: '#leave',
      entityType: 'LeaveRequest',
      entityId: cancelled.id,
    });
    return cancelled;
  });
  res.json({ request: toRequest(result) });
}));

router.get('/team', requirePermission('REVIEW_LEAVE'), asyncHandler(async (req, res) => {
  const status = req.query.status ?? 'PENDING';
  if (status !== 'ALL' && !['PENDING', 'APPROVED', 'DECLINED', 'CANCELLED'].includes(status)) throw new HttpError(400, 'Choose a valid leave status filter.');
  const branchId = branchIdForRequest(req.auth.user, req.query.branchId);
  const records = await prisma.leaveRequest.findMany({
    where: {
      ...(status === 'ALL' ? {} : { status }),
      requester: { officeId: req.auth.user.officeId, ...(branchId ? { branchId } : {}) },
    },
    include: { requester: { select: { id: true, firstName: true, lastName: true, email: true, jobTitle: true, employeeCode: true, branch: { select: { id: true, code: true, name: true } } } } },
    orderBy: [{ status: 'asc' }, { startDate: 'asc' }, { createdAt: 'asc' }],
    take: 100,
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ requests: records.map((record) => toRequest(record)), pageSize: 100 });
}));

router.patch('/team/:id/decision', requirePermission('REVIEW_LEAVE'), asyncHandler(async (req, res) => {
  const { decision, reviewNotes } = req.body ?? {};
  if (!['approve', 'decline'].includes(decision)) throw new HttpError(400, 'Choose approve or decline.');
  if (reviewNotes !== undefined && (typeof reviewNotes !== 'string' || reviewNotes.length > 1000)) throw new HttpError(400, 'Review notes must be 1,000 characters or fewer.');
  const notes = reviewNotes?.trim() || null;
  if (decision === 'decline' && (!notes || notes.length < 3)) throw new HttpError(400, 'Add a short reason when declining a request.');

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.leaveRequest.findFirst({
      where: { id: req.params.id, ...branchRelationScope(req.auth.user, undefined, 'requester') },
      select: { id: true, userId: true },
    });
    if (!existing) throw new HttpError(404, 'That leave request was not found in your office.');
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${existing.userId}::uuid FOR UPDATE`;
    const current = await tx.leaveRequest.findUnique({ where: { id: existing.id }, select: REQUEST_SELECT });
    if (current.status !== 'PENDING') throw new HttpError(409, 'This leave request has already been reviewed.', 'LEAVE_ALREADY_REVIEWED');

    if (decision === 'approve') {
      await assertBalanceAvailable(tx, current.userId, current, req.leaveOffice, current.id);
    }
    const status = decision === 'approve' ? 'APPROVED' : 'DECLINED';
    const update = await tx.leaveRequest.updateMany({
      where: { id: current.id, status: 'PENDING' },
      data: { status, reviewedById: req.auth.user.id, reviewedAt: new Date(), reviewNotes: notes },
    });
    if (!update.count) throw new HttpError(409, 'This leave request has already been reviewed.', 'LEAVE_ALREADY_REVIEWED');
    const reviewed = await tx.leaveRequest.findUnique({ where: { id: current.id }, select: REQUEST_SELECT });
    await tx.auditLog.create({
      data: {
        actorId: req.auth.user.id,
        action: decision === 'approve' ? 'LEAVE_REQUEST_APPROVED' : 'LEAVE_REQUEST_DECLINED',
        targetType: 'LeaveRequest',
        targetId: current.id,
        details: { type: current.type, startDate: dateKey(current.startDate), endDate: dateKey(current.endDate), days: current.days },
      },
    });
    await notifyUsers(tx, [current.userId], {
      type: decision === 'approve' ? 'LEAVE_APPROVED' : 'LEAVE_DECLINED',
      title: decision === 'approve' ? 'Leave request approved' : 'Leave request declined',
      message: decision === 'approve' ? 'Your leave request was approved.' : `Your leave request was declined${notes ? `: ${notes}` : '.'}`,
      href: '#leave',
      entityType: 'LeaveRequest',
      entityId: current.id,
    });
    return reviewed;
  });
  res.json({ request: toRequest(result) });
}));

export default router;
