import { Router } from 'express';
import { prisma } from '../config/prisma.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { asyncHandler, HttpError } from '../utils/http.js';
import { branchIdForRequest, branchRelationScope } from '../utils/branchScope.js';
import { effectiveOfficeRules } from '../utils/officeRules.js';
import { verifyLocation } from '../services/geofence.js';

const router = Router();
const EMPLOYEE_SELECT = { id: true, firstName: true, lastName: true, email: true, jobTitle: true, employeeCode: true, role: true, branch: { select: { id: true, code: true, name: true } } };
const ATTENDANCE_SELECT = {
  id: true,
  userId: true,
  workDate: true,
  checkInAt: true,
  checkOutAt: true,
  breakStartedAt: true,
  breakEndedAt: true,
  locationCheckOut: true,
  locationReviewRequired: true,
  locationAwayMs: true,
  createdAt: true,
  updatedAt: true,
};

router.use(requireAuth, asyncHandler(async (req, _res, next) => {
  const [officeRecord, branch] = await Promise.all([
    prisma.office.findUnique({ where: { id: req.auth.user.officeId } }),
    prisma.branch.findUnique({ where: { id: req.auth.user.branchId }, select: { timeZone: true, workingDays: true, workDayStart: true, workDayEnd: true, annualLeaveDays: true, sickLeaveDays: true } }),
  ]);
  if (!officeRecord || !branch) throw new HttpError(404, 'The office work schedule was not found.');
  const office = effectiveOfficeRules(officeRecord, branch);
  req.attendanceOffice = {
    timeZone: office.timeZone,
    workingDays: office.workingDays.map(Number),
    workDayStart: office.workDayStart,
    workDayEnd: office.workDayEnd,
  };
  req.attendanceSchedule = await prisma.user.findUnique({ where: { id: req.auth.user.id }, select: { dutyStart: true, dutyEnd: true, dutyBreakStart: true, dutyBreakEnd: true } });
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

function officeDateInfo(now, office) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: office.timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const key = `${values.year}-${values.month}-${values.day}`;
  const workDate = parseDate(key, 'Office date');
  const jsWeekday = workDate.getUTCDay();
  return { key, workDate, weekday: jsWeekday === 0 ? 7 : jsWeekday };
}

function officeWeekday(workDate) {
  const weekday = workDate.getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

function parsePositiveInt(value, fallback, max) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) throw new HttpError(400, 'Page and pageSize must be positive whole numbers.');
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) throw new HttpError(400, `Choose a value between 1 and ${max}.`);
  return parsed;
}

function dateRange(query, defaultFrom, defaultTo) {
  const from = query.from === undefined ? defaultFrom : parseDate(query.from, 'from');
  const to = query.to === undefined ? defaultTo : parseDate(query.to, 'to');
  if (from > to) throw new HttpError(400, 'The from date must be on or before the to date.');
  const spanDays = (to.getTime() - from.getTime()) / 86_400_000;
  if (spanDays > 366) throw new HttpError(400, 'Choose a date range of one year or less.');
  return { from, to };
}

function workRules(office) {
  return {
    timeZone: office.timeZone,
    workingDays: office.workingDays,
    workDayStart: office.workDayStart,
    workDayEnd: office.workDayEnd,
  };
}

function attendanceView(record, withEmployee = false) {
  if (!record) return null;
  return {
    id: record.id,
    userId: record.userId,
    workDate: dateKey(record.workDate),
    checkInAt: record.checkInAt,
    checkOutAt: record.checkOutAt,
    breakStartedAt: record.breakStartedAt,
    breakEndedAt: record.breakEndedAt,
    locationCheckOut: record.locationCheckOut,
    locationReviewRequired: record.locationReviewRequired,
    workedMinutes: Math.max(0, Math.floor(((record.checkOutAt ?? new Date()) - record.checkInAt - record.locationAwayMs - (record.breakStartedAt ? (record.breakEndedAt ?? record.checkOutAt ?? new Date()) - record.breakStartedAt : 0)) / 60_000)),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    ...(withEmployee ? { employee: record.user } : {}),
  };
}

function parseInstant(value, field) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
    throw new HttpError(400, `${field} must be an ISO timestamp with a timezone.`);
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new HttpError(400, `${field} is not a valid timestamp.`);
  return parsed;
}

function subtractCalendarDays(date, count) {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() - count);
  return result;
}

router.get('/me', asyncHandler(async (req, res) => {
  const office = req.attendanceOffice;
  const today = officeDateInfo(new Date(), office);
  const { from, to } = dateRange(req.query, subtractCalendarDays(today.workDate, 29), today.workDate);
  const page = parsePositiveInt(req.query.page, 1, 1_000_000);
  const pageSize = parsePositiveInt(req.query.pageSize, 15, 100);
  const where = { userId: req.auth.user.id, workDate: { gte: from, lte: to } };

  const [todayRecord, openRecord, total, records, holiday] = await Promise.all([
    prisma.attendance.findFirst({ where: { userId: req.auth.user.id, workDate: today.workDate }, select: ATTENDANCE_SELECT }),
    prisma.attendance.findFirst({ where: { userId: req.auth.user.id, checkOutAt: null }, orderBy: [{ workDate: 'desc' }, { checkInAt: 'desc' }], select: ATTENDANCE_SELECT }),
    prisma.attendance.count({ where }),
    prisma.attendance.findMany({ where, orderBy: [{ workDate: 'desc' }, { checkInAt: 'desc' }], skip: (page - 1) * pageSize, take: pageSize, select: ATTENDANCE_SELECT }),
    prisma.officeHoliday.findFirst({ where: { officeId: req.auth.user.officeId, date: today.workDate, OR: [{ branchId: null }, { branchId: req.auth.user.branchId }] }, select: { name: true } }),
  ]);

  res.setHeader('Cache-Control', 'no-store');
  res.json({
    today: { workDate: today.key, isWorkingDay: office.workingDays.includes(today.weekday) && !holiday, isHoliday: Boolean(holiday), holidayName: holiday?.name ?? null, attendance: attendanceView(todayRecord) },
    openAttendance: attendanceView(openRecord),
    dutySchedule: req.attendanceSchedule,
    workRules: workRules(office),
    history: records.map((record) => attendanceView(record)),
    pagination: { page, pageSize, total, pageCount: Math.ceil(total / pageSize) },
    range: { from: dateKey(from), to: dateKey(to) },
  });
}));

router.post('/check-in', asyncHandler(async (req, res) => {
  verifyLocation(req.auth.user.branch, req.body?.location);
  const office = req.attendanceOffice;
  const now = new Date();
  const today = officeDateInfo(now, office);
  const openRecord = await prisma.attendance.findFirst({ where: { userId: req.auth.user.id, checkOutAt: null }, select: { id: true } });
  if (openRecord) throw new HttpError(409, 'Check out of your current attendance record before starting another.', 'OPEN_ATTENDANCE_EXISTS');
  if (!office.workingDays.includes(today.weekday)) throw new HttpError(409, 'Today is not a scheduled office work day.', 'NON_WORKING_DAY');
  const holiday = await prisma.officeHoliday.findFirst({ where: { officeId: req.auth.user.officeId, date: today.workDate, OR: [{ branchId: null }, { branchId: req.auth.user.branchId }] }, select: { name: true } });
  if (holiday) throw new HttpError(409, `The office is closed for ${holiday.name}.`, 'OFFICE_HOLIDAY');

  const interrupted = await prisma.attendance.findUnique({ where: { userId_workDate: { userId: req.auth.user.id, workDate: today.workDate } }, select: ATTENDANCE_SELECT });
  if (interrupted?.locationCheckOut && interrupted.checkOutAt && interrupted.locationReviewRequired) {
    // An ongoing scheduled break already accounts for the time away.
    const gap = interrupted.breakStartedAt && !interrupted.breakEndedAt ? 0 : Math.max(0, now.getTime() - interrupted.checkOutAt.getTime());
    const record = await prisma.$transaction(async (tx) => {
      const changed = await tx.attendance.updateMany({ where: { id: interrupted.id, checkOutAt: interrupted.checkOutAt, locationCheckOut: true }, data: { checkOutAt: null, locationCheckOut: false, locationAwayMs: { increment: gap } } });
      if (!changed.count) throw new HttpError(409, 'This attendance record has changed. Refresh and try again.');
      await tx.auditLog.create({ data: { actorId: req.auth.user.id, action: 'ATTENDANCE_LOCATION_RESUMED', targetType: 'Attendance', targetId: interrupted.id, details: { awayMs: gap } } });
      return tx.attendance.findUnique({ where: { id: interrupted.id }, select: ATTENDANCE_SELECT });
    });
    return res.status(200).json({ attendance: attendanceView(record), today: { workDate: today.key, isWorkingDay: true }, workRules: workRules(office) });
  }

  try {
    const record = await prisma.attendance.create({
      data: { userId: req.auth.user.id, workDate: today.workDate, checkInAt: now },
      select: ATTENDANCE_SELECT,
    });
    res.status(201).json({ attendance: attendanceView(record), today: { workDate: today.key, isWorkingDay: true }, workRules: workRules(office) });
  } catch (error) {
    if (error.code === 'P2002') throw new HttpError(409, 'You already checked in for this office work day.', 'ALREADY_CHECKED_IN');
    throw error;
  }
}));

router.post('/check-out', asyncHandler(async (req, res) => {
  const current = await prisma.attendance.findFirst({
    where: { userId: req.auth.user.id, checkOutAt: null },
    orderBy: [{ workDate: 'desc' }, { checkInAt: 'desc' }],
    select: ATTENDANCE_SELECT,
  });
  if (!current) throw new HttpError(409, 'There is no open attendance record to check out.', 'NO_OPEN_ATTENDANCE');
  if (current.breakStartedAt && !current.breakEndedAt) throw new HttpError(409, 'End your break before checking out.', 'BREAK_IN_PROGRESS');
  if (req.attendanceSchedule?.dutyBreakStart && current.workDate.getTime() === officeDateInfo(new Date(), req.attendanceOffice).workDate.getTime() && !current.breakEndedAt) throw new HttpError(409, 'Record your scheduled two-hour break before checking out.', 'BREAK_NOT_RECORDED');

  const now = new Date();
  if (now < current.checkInAt) throw new HttpError(409, 'The office clock is earlier than your check-in time.', 'INVALID_CHECK_OUT_TIME');
  const elapsedMs = now.getTime() - current.checkInAt.getTime();
  const breakMs = current.breakStartedAt && current.breakEndedAt ? current.breakEndedAt.getTime() - current.breakStartedAt.getTime() : 0;
  if (elapsedMs - breakMs - current.locationAwayMs < 10 * 60 * 60 * 1000) throw new HttpError(409, 'Complete 10 hours of duty time before checking out.', 'DUTY_HOURS_INCOMPLETE');
  const result = await prisma.attendance.updateMany({ where: { id: current.id, checkOutAt: null }, data: { checkOutAt: now } });
  if (!result.count) throw new HttpError(409, 'This attendance record was already checked out.', 'ALREADY_CHECKED_OUT');
  const record = await prisma.attendance.findUnique({ where: { id: current.id }, select: ATTENDANCE_SELECT });
  res.json({ attendance: attendanceView(record) });
}));

router.post('/break/start', asyncHandler(async (req, res) => {
  if (!req.attendanceSchedule?.dutyBreakStart) throw new HttpError(403, 'Your duty schedule does not include a break.', 'BREAK_NOT_SCHEDULED');
  const current = await prisma.attendance.findFirst({ where: { userId: req.auth.user.id, checkOutAt: null }, orderBy: [{ workDate: 'desc' }, { checkInAt: 'desc' }], select: ATTENDANCE_SELECT });
  if (!current) throw new HttpError(409, 'Check in before starting your scheduled break.', 'NO_OPEN_ATTENDANCE');
  if (current.workDate.getTime() !== officeDateInfo(new Date(), req.attendanceOffice).workDate.getTime()) throw new HttpError(409, 'A break can only be recorded on today’s attendance.', 'BREAK_WRONG_DAY');
  if (current.breakStartedAt) throw new HttpError(409, current.breakEndedAt ? 'Your scheduled break has already been recorded.' : 'Your break is already in progress.', 'BREAK_ALREADY_RECORDED');
  const now = new Date();
  const localTime = new Intl.DateTimeFormat('en-GB', { timeZone: req.attendanceOffice.timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
  if (localTime < req.attendanceSchedule.dutyBreakStart) throw new HttpError(409, `Your scheduled break starts at ${req.attendanceSchedule.dutyBreakStart}.`, 'BREAK_NOT_DUE');
  const changed = await prisma.attendance.updateMany({ where: { id: current.id, checkOutAt: null, breakStartedAt: null }, data: { breakStartedAt: now } });
  if (!changed.count) throw new HttpError(409, 'Attendance changed. Refresh and try again.');
  const attendance = await prisma.attendance.findUnique({ where: { id: current.id }, select: ATTENDANCE_SELECT });
  res.json({ attendance: attendanceView(attendance) });
}));

router.post('/break/end', asyncHandler(async (req, res) => {
  const current = await prisma.attendance.findFirst({ where: { userId: req.auth.user.id, checkOutAt: null }, orderBy: [{ workDate: 'desc' }, { checkInAt: 'desc' }], select: ATTENDANCE_SELECT });
  if (!current?.breakStartedAt) throw new HttpError(409, 'Start your scheduled break before ending it.', 'NO_BREAK_IN_PROGRESS');
  if (current.workDate.getTime() !== officeDateInfo(new Date(), req.attendanceOffice).workDate.getTime()) throw new HttpError(409, 'A break can only be recorded on today’s attendance.', 'BREAK_WRONG_DAY');
  if (current.breakEndedAt) throw new HttpError(409, 'Your break has already ended.', 'BREAK_ALREADY_ENDED');
  const now = new Date();
  if (now < new Date(current.breakStartedAt.getTime() + 2 * 60 * 60 * 1000)) throw new HttpError(409, 'The scheduled break is two hours. You can check back in after it ends.', 'BREAK_NOT_FINISHED');
  const changed = await prisma.attendance.updateMany({ where: { id: current.id, checkOutAt: null, breakEndedAt: null }, data: { breakEndedAt: now } });
  if (!changed.count) throw new HttpError(409, 'Attendance changed. Refresh and try again.');
  const attendance = await prisma.attendance.findUnique({ where: { id: current.id }, select: ATTENDANCE_SELECT });
  res.json({ attendance: attendanceView(attendance) });
}));

router.get('/team', requirePermission('REVIEW_ATTENDANCE'), asyncHandler(async (req, res) => {
  const office = req.attendanceOffice;
  const today = officeDateInfo(new Date(), office);
  const { from, to } = dateRange(req.query, today.workDate, today.workDate);
  const page = parsePositiveInt(req.query.page, 1, 1_000_000);
  const pageSize = parsePositiveInt(req.query.pageSize, 25, 100);
  const search = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (search.length > 100) throw new HttpError(400, 'Search must be 100 characters or fewer.');
  const branchId = branchIdForRequest(req.auth.user, req.query.branchId);
  const where = { workDate: { gte: from, lte: to }, user: { officeId: req.auth.user.officeId, ...(branchId ? { branchId } : {}) } };
  if (req.query.employeeId !== undefined) {
    if (typeof req.query.employeeId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(req.query.employeeId)) {
      throw new HttpError(400, 'Employee id is invalid.');
    }
    where.userId = req.query.employeeId;
  }
  if (search) {
    where.user = {
      ...where.user,
      OR: [
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { employeeCode: { contains: search, mode: 'insensitive' } },
      ],
    };
  }

  const select = { ...ATTENDANCE_SELECT, user: { select: EMPLOYEE_SELECT } };
  const [total, records] = await Promise.all([
    prisma.attendance.count({ where }),
    prisma.attendance.findMany({ where, select, orderBy: [{ workDate: 'desc' }, { checkInAt: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
  ]);
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    attendance: records.map((record) => attendanceView(record, true)),
    workRules: workRules(office),
    pagination: { page, pageSize, total, pageCount: Math.ceil(total / pageSize) },
    range: { from: dateKey(from), to: dateKey(to) },
  });
}));

router.patch('/:id', requirePermission('REVIEW_ATTENDANCE'), asyncHandler(async (req, res) => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(req.params.id)) throw new HttpError(400, 'Attendance id is invalid.');
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Provide attendance correction fields.');
  const allowed = new Set(['checkInAt', 'checkOutAt', 'breakStartedAt', 'breakEndedAt', 'reason']);
  const invalid = Object.keys(body).filter((key) => !allowed.has(key));
  if (invalid.length) throw new HttpError(400, `These fields cannot be changed here: ${invalid.join(', ')}.`);
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (reason.length < 5 || reason.length > 500) throw new HttpError(400, 'Provide a correction reason between 5 and 500 characters.');
  if (!['checkInAt', 'checkOutAt', 'breakStartedAt', 'breakEndedAt'].some((key) => Object.hasOwn(body, key))) throw new HttpError(400, 'Choose an attendance time to correct.');

  const existing = await prisma.attendance.findFirst({
    where: { id: req.params.id, ...branchRelationScope(req.auth.user) },
    select: ATTENDANCE_SELECT,
  });
  if (!existing) throw new HttpError(404, 'Attendance record was not found.');

  const data = {};
  if (Object.hasOwn(body, 'checkInAt')) data.checkInAt = parseInstant(body.checkInAt, 'checkInAt');
  if (Object.hasOwn(body, 'checkOutAt')) data.checkOutAt = body.checkOutAt === null ? null : parseInstant(body.checkOutAt, 'checkOutAt');
  if (Object.hasOwn(body, 'breakStartedAt')) data.breakStartedAt = body.breakStartedAt === null ? null : parseInstant(body.breakStartedAt, 'breakStartedAt');
  if (Object.hasOwn(body, 'breakEndedAt')) data.breakEndedAt = body.breakEndedAt === null ? null : parseInstant(body.breakEndedAt, 'breakEndedAt');
  const nextCheckIn = data.checkInAt ?? existing.checkInAt;
  const nextCheckOut = Object.hasOwn(data, 'checkOutAt') ? data.checkOutAt : existing.checkOutAt;
  const nextBreakStart = Object.hasOwn(data, 'breakStartedAt') ? data.breakStartedAt : existing.breakStartedAt;
  const nextBreakEnd = Object.hasOwn(data, 'breakEndedAt') ? data.breakEndedAt : existing.breakEndedAt;
  const office = req.attendanceOffice;
  const correctedWorkDate = officeDateInfo(nextCheckIn, office).key;
  if (correctedWorkDate !== dateKey(existing.workDate)) throw new HttpError(400, 'A correction must keep check-in on the recorded office work date.');
  if (!office.workingDays.includes(officeWeekday(existing.workDate))) throw new HttpError(400, 'The recorded work date is not a scheduled office work day.');
  if (nextCheckOut && nextCheckOut < nextCheckIn) throw new HttpError(400, 'Check-out must be on or after check-in.');
  if (Boolean(nextBreakStart) !== Boolean(nextBreakEnd)) throw new HttpError(400, 'Provide both break start and break end, or clear both.');
  if (nextBreakStart && (nextBreakStart < nextCheckIn || (nextCheckOut && nextBreakEnd > nextCheckOut) || nextBreakEnd - nextBreakStart < 2 * 60 * 60 * 1000)) throw new HttpError(400, 'The break must be within the attendance record and last at least two hours.');
  if (nextCheckOut && nextCheckOut - nextCheckIn - existing.locationAwayMs - (nextBreakStart ? nextBreakEnd - nextBreakStart : 0) < 10 * 60 * 60 * 1000 && !existing.locationReviewRequired) throw new HttpError(400, 'Corrected attendance must include 10 duty hours.');

  const updated = await prisma.$transaction(async (tx) => {
    const record = await tx.attendance.update({ where: { id: existing.id }, data: { ...data, locationReviewRequired: false }, select: ATTENDANCE_SELECT });
    await tx.auditLog.create({
      data: {
        actorId: req.auth.user.id,
        action: 'ATTENDANCE_CORRECTED',
        targetType: 'Attendance',
        targetId: record.id,
        details: {
          reason,
          previous: { checkInAt: existing.checkInAt.toISOString(), breakStartedAt: existing.breakStartedAt?.toISOString() ?? null, breakEndedAt: existing.breakEndedAt?.toISOString() ?? null, checkOutAt: existing.checkOutAt?.toISOString() ?? null },
          updated: { checkInAt: record.checkInAt.toISOString(), breakStartedAt: record.breakStartedAt?.toISOString() ?? null, breakEndedAt: record.breakEndedAt?.toISOString() ?? null, checkOutAt: record.checkOutAt?.toISOString() ?? null },
        },
      },
    });
    return record;
  });
  res.json({ attendance: attendanceView(updated) });
}));

export default router;
