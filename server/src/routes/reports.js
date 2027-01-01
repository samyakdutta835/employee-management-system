import { Router } from 'express';
import { prisma } from '../config/prisma.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { asyncHandler, HttpError } from '../utils/http.js';
import { branchIdForRequest } from '../utils/branchScope.js';

const router = Router();
router.use(requireAuth, requirePermission('VIEW_REPORTS'));

function dateKey(date) {
  return date.toISOString().slice(0, 10);
}

function officeToday(timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function parseDate(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new HttpError(400, `${label} must use YYYY-MM-DD format.`);
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || dateKey(date) !== value) throw new HttpError(400, `${label} is not a valid calendar date.`);
  return date;
}

function rangeFor(query, timeZone) {
  const today = parseDate(officeToday(timeZone), 'Office date');
  const defaultFrom = new Date(today);
  defaultFrom.setUTCDate(defaultFrom.getUTCDate() - 29);
  const from = query.from === undefined ? defaultFrom : parseDate(query.from, 'from');
  const to = query.to === undefined ? today : parseDate(query.to, 'to');
  if (from > to) throw new HttpError(400, 'The from date must be on or before the to date.');
  if ((to.getTime() - from.getTime()) / 86_400_000 > 365) throw new HttpError(400, 'Report ranges cannot be longer than 366 calendar days.');
  return { from, to };
}

function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^\s*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function csv(rows) {
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

function localTimestamp(value, timeZone) {
  if (!value) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(value);
  const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${fields.year}-${fields.month}-${fields.day} ${fields.hour}:${fields.minute}:${fields.second}`;
}

async function reportData(officeId, branchId, from, to) {
  const userWhere = { officeId, ...(branchId ? { branchId } : {}) };
  const [attendanceRows, leaveRows, accountStatusRows] = await Promise.all([
    prisma.attendance.findMany({
      where: { workDate: { gte: from, lte: to }, user: userWhere },
      select: { id: true, userId: true, workDate: true },
      orderBy: [{ workDate: 'asc' }, { checkInAt: 'asc' }],
      take: 25_000,
    }),
    prisma.leaveRequest.findMany({
      where: { startDate: { lte: to }, endDate: { gte: from }, requester: userWhere },
      select: { type: true, status: true, days: true },
      take: 25_000,
    }),
    prisma.user.groupBy({ by: ['accountStatus'], where: { ...userWhere, role: { in: ['EMPLOYEE', 'SENIOR_STAFF'] } }, _count: { _all: true } }),
  ]);
  const attendanceByDate = new Map();
  for (const record of attendanceRows) {
    const key = dateKey(record.workDate);
    attendanceByDate.set(key, (attendanceByDate.get(key) ?? 0) + 1);
  }
  const leaveByStatus = { PENDING: 0, APPROVED: 0, DECLINED: 0, CANCELLED: 0 };
  const leaveByType = { ANNUAL: 0, SICK: 0, UNPAID: 0, OTHER: 0 };
  let leaveDays = 0;
  for (const request of leaveRows) {
    leaveByStatus[request.status] = (leaveByStatus[request.status] ?? 0) + 1;
    leaveByType[request.type] = (leaveByType[request.type] ?? 0) + 1;
    leaveDays += request.days;
  }
  const employeesByStatus = Object.fromEntries(accountStatusRows.map((row) => [row.accountStatus, row._count._all]));
  return {
    attendance: {
      records: attendanceRows.length,
      uniquePeople: new Set(attendanceRows.map((record) => record.userId)).size,
      byDate: [...attendanceByDate].map(([date, count]) => ({ date, count })),
    },
    leave: { requests: leaveRows.length, days: leaveDays, byStatus: leaveByStatus, byType: leaveByType },
    employees: { total: Object.values(employeesByStatus).reduce((sum, count) => sum + count, 0), byStatus: employeesByStatus },
  };
}

router.get('/', asyncHandler(async (req, res) => {
  const office = await prisma.office.findUnique({ where: { id: req.auth.user.officeId }, select: { timeZone: true } });
  if (!office) throw new HttpError(404, 'The office was not found.');
  const branchId = branchIdForRequest(req.auth.user, req.query.branchId);
  const range = rangeFor(req.query, office.timeZone);
  const [report, branch] = await Promise.all([
    reportData(req.auth.user.officeId, branchId, range.from, range.to),
    branchId ? prisma.branch.findFirst({ where: { id: branchId, officeId: req.auth.user.officeId }, select: { id: true, code: true, name: true } }) : Promise.resolve(null),
  ]);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ report, range: { from: dateKey(range.from), to: dateKey(range.to) }, timeZone: office.timeZone, branch });
}));

router.get('/export', asyncHandler(async (req, res) => {
  const type = req.query.type;
  if (!['attendance', 'leave'].includes(type)) throw new HttpError(400, 'Choose attendance or leave as the report type.');
  const office = await prisma.office.findUnique({ where: { id: req.auth.user.officeId }, select: { timeZone: true } });
  if (!office) throw new HttpError(404, 'The office was not found.');
  const branchId = branchIdForRequest(req.auth.user, req.query.branchId);
  const userWhere = { officeId: req.auth.user.officeId, ...(branchId ? { branchId } : {}) };
  const range = rangeFor(req.query, office.timeZone);
  let rows;
  if (type === 'attendance') {
    const records = await prisma.attendance.findMany({
      where: { workDate: { gte: range.from, lte: range.to }, user: userWhere },
      include: { user: { select: { employeeCode: true, firstName: true, lastName: true, jobTitle: true, branch: { select: { name: true } } } } },
      orderBy: [{ workDate: 'asc' }, { user: { lastName: 'asc' } }, { checkInAt: 'asc' }],
      take: 25_000,
    });
    rows = [
      ['Employee code', 'First name', 'Last name', 'Job title', 'Branch', 'Office date', 'Check-in (office time)', 'Break start (office time)', 'Break end (office time)', 'Check-out (office time)', 'Duty hours'],
      ...records.map((record) => {
        const elapsed = record.checkOutAt ? record.checkOutAt - record.checkInAt : 0;
        const breakMs = record.breakStartedAt && record.breakEndedAt ? record.breakEndedAt - record.breakStartedAt : 0;
        const hours = record.checkOutAt ? Math.max(0, (elapsed - breakMs - record.locationAwayMs) / 3_600_000).toFixed(2) : '';
        return [record.user.employeeCode, record.user.firstName, record.user.lastName, record.user.jobTitle, record.user.branch.name, dateKey(record.workDate), localTimestamp(record.checkInAt, office.timeZone), localTimestamp(record.breakStartedAt, office.timeZone), localTimestamp(record.breakEndedAt, office.timeZone), localTimestamp(record.checkOutAt, office.timeZone), hours];
      }),
    ];
  } else {
    const records = await prisma.leaveRequest.findMany({
      where: { startDate: { lte: range.to }, endDate: { gte: range.from }, requester: userWhere },
      include: {
        requester: { select: { employeeCode: true, firstName: true, lastName: true, jobTitle: true, branch: { select: { name: true } } } },
        reviewer: { select: { firstName: true, lastName: true } },
      },
      orderBy: [{ startDate: 'asc' }, { createdAt: 'asc' }],
      take: 25_000,
    });
    rows = [
      ['Employee code', 'First name', 'Last name', 'Job title', 'Branch', 'Type', 'Status', 'Start date', 'End date', 'Working days', 'Reviewer', 'Reviewed at'],
      ...records.map((record) => [
        record.requester.employeeCode, record.requester.firstName, record.requester.lastName, record.requester.jobTitle, record.requester.branch.name,
        record.type, record.status, dateKey(record.startDate), dateKey(record.endDate), record.days,
        record.reviewer ? `${record.reviewer.firstName} ${record.reviewer.lastName}` : '',
        localTimestamp(record.reviewedAt, office.timeZone),
      ]),
    ];
  }
  const filename = `sctc-${type}-${dateKey(range.from)}-to-${dateKey(range.to)}.csv`;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(csv(rows));
}));

export default router;
