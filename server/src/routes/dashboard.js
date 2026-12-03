import { Router } from 'express';
import { prisma } from '../config/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler, HttpError } from '../utils/http.js';
import { branchIdForRequest } from '../utils/branchScope.js';
import { effectiveOfficeRules } from '../utils/officeRules.js';

const router = Router();
const PAID_LEAVE_TYPES = ['ANNUAL', 'SICK'];

router.use(requireAuth);

function officeDate(timeZone, date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const key = `${values.year}-${values.month}-${values.day}`;
  const parsed = new Date(`${key}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) throw new HttpError(500, 'The office date could not be calculated.');
  return { key, date: parsed };
}

function dayKey(date) {
  return date.toISOString().slice(0, 10);
}

function hasPermission(user, permission) {
  return user.role === 'PROPRIETOR' || user.permissionGrants?.some((grant) => grant.permission === permission);
}

function balancesForYear(requests, year, office) {
  return PAID_LEAVE_TYPES.map((type) => {
    const allowance = Number(type === 'ANNUAL' ? office.annualLeaveDays : office.sickLeaveDays);
    const matching = requests.filter((request) => request.type === type);
    const sum = (status) => matching
      .filter((request) => request.status === status)
      .reduce((total, request) => total + Number(request.daysByYear?.[String(year)] ?? 0), 0);
    const used = sum('APPROVED');
    const pending = sum('PENDING');
    return { type, year, allowance, used, pending, remaining: Math.max(0, allowance - used - pending) };
  });
}

router.get('/', asyncHandler(async (req, res) => {
  const user = req.auth.user;
  const [officeRecord, userBranch] = await Promise.all([
    prisma.office.findUnique({ where: { id: user.officeId } }),
    prisma.branch.findUnique({ where: { id: user.branchId } }),
  ]);
  const office = effectiveOfficeRules(officeRecord, userBranch);
  if (!office) throw new HttpError(404, 'The office was not found.');

  const branchId = branchIdForRequest(user, req.query.branchId);
  const scopedUser = { officeId: office.id, ...(branchId ? { branchId } : {}) };
  const scopedEmployee = { ...scopedUser, accountStatus: 'ACTIVE' };
  const scopedRequester = { officeId: office.id, ...(branchId ? { branchId } : {}) };

  const today = officeDate(office.timeZone);
  const year = today.date.getUTCFullYear();
  const yearStart = new Date(Date.UTC(year, 0, 1));
  const yearEnd = new Date(Date.UTC(year, 11, 31));
  const weekday = today.date.getUTCDay() || 7;
  const weekStart = new Date(today.date);
  weekStart.setUTCDate(weekStart.getUTCDate() - weekday + 1);
  const canViewReports = hasPermission(user, 'VIEW_REPORTS');
  const canReviewLeave = hasPermission(user, 'REVIEW_LEAVE');

  const [todayAttendance, openAttendance, myRequests, myYearRequests, myPendingLeaveCount, unreadNotifications, holidays, announcements] = await Promise.all([
    prisma.attendance.findFirst({ where: { userId: user.id, workDate: today.date }, select: { id: true, checkInAt: true, checkOutAt: true } }),
    prisma.attendance.findFirst({ where: { userId: user.id, checkOutAt: null }, orderBy: [{ workDate: 'desc' }, { checkInAt: 'desc' }], select: { id: true, workDate: true, checkInAt: true } }),
    prisma.leaveRequest.findMany({
      where: { userId: user.id, status: { in: ['PENDING', 'APPROVED'] }, endDate: { gte: today.date } },
      orderBy: [{ startDate: 'asc' }, { createdAt: 'desc' }], take: 5,
      select: { id: true, type: true, status: true, startDate: true, endDate: true, days: true },
    }),
    prisma.leaveRequest.findMany({
      where: { userId: user.id, status: { in: ['PENDING', 'APPROVED'] }, startDate: { lte: yearEnd }, endDate: { gte: yearStart } },
      select: { type: true, status: true, daysByYear: true },
    }),
    prisma.leaveRequest.count({ where: { userId: user.id, status: 'PENDING' } }),
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
    prisma.officeHoliday.findMany({ where: { officeId: office.id, date: today.date, OR: [{ branchId: null }, { branchId: user.branchId }] }, select: { name: true } }),
    prisma.officeAnnouncement.findMany({
      where: { officeId: office.id, publishedAt: { not: null }, OR: [{ expiresOn: null }, { expiresOn: { gte: today.date } }] },
      orderBy: { publishedAt: 'desc' }, take: 3,
      select: { id: true, title: true, body: true, publishedAt: true, expiresOn: true },
    }),
  ]);

  const personal = {
    attendance: todayAttendance,
    openAttendance,
    upcomingLeave: myRequests.map((request) => ({ ...request, startDate: dayKey(request.startDate), endDate: dayKey(request.endDate) })),
    leaveBalances: balancesForYear(myYearRequests, year, office),
    pendingLeaveCount: myPendingLeaveCount,
    unreadNotificationCount: unreadNotifications,
  };
  const response = {
    date: today.key,
    office: { name: office.name, timeZone: office.timeZone, workingDays: office.workingDays, workDayStart: office.workDayStart, workDayEnd: office.workDayEnd },
    branch: user.branch ? { id: user.branch.id, code: user.branch.code, name: user.branch.name } : null,
    today: {
      isWorkingDay: office.workingDays.includes(weekday) && holidays.length === 0,
      isHoliday: holidays.length > 0,
      holidayName: holidays[0]?.name ?? null,
      attendance: todayAttendance,
    },
    personal,
    announcements,
    canViewReports,
    canReviewLeave,
    ...(user.role === 'PROPRIETOR' ? { canReviewAccounts: true } : {}),
  };

  if (canReviewLeave || user.role === 'PROPRIETOR') {
    response.reviewQueue = {
      pendingLeave: canReviewLeave ? await prisma.leaveRequest.count({ where: { status: 'PENDING', requester: scopedRequester } }) : 0,
      pendingAccounts: user.role === 'PROPRIETOR' ? await prisma.user.count({ where: { officeId: office.id, role: 'EMPLOYEE', accountStatus: 'PENDING' } }) : 0,
    };
  }

  if (canViewReports) {
    const monthStart = new Date(Date.UTC(year, today.date.getUTCMonth(), 1));
    const upcomingEnd = new Date(today.date);
    upcomingEnd.setUTCDate(upcomingEnd.getUTCDate() + 30);
    const [activePeople, presentToday, onLeaveToday, pendingLeave, pendingAccounts, attendanceRows, upcomingLeave] = await Promise.all([
      prisma.user.count({ where: { ...scopedEmployee, role: { in: ['EMPLOYEE', 'SENIOR_STAFF'] } } }),
      prisma.attendance.count({ where: { workDate: today.date, user: { ...scopedEmployee, role: { in: ['EMPLOYEE', 'SENIOR_STAFF'] } } } }),
      prisma.leaveRequest.count({ where: { status: 'APPROVED', startDate: { lte: today.date }, endDate: { gte: today.date }, requester: { ...scopedEmployee } } }),
      prisma.leaveRequest.count({ where: { status: 'PENDING', requester: { ...scopedEmployee } } }),
      user.role === 'PROPRIETOR' ? prisma.user.count({ where: { officeId: office.id, role: 'EMPLOYEE', accountStatus: 'PENDING' } }) : Promise.resolve(null),
      prisma.attendance.findMany({
        where: { workDate: { gte: weekStart, lt: new Date(today.date.getTime() + 86_400_000) }, user: { ...scopedUser, role: { in: ['EMPLOYEE', 'SENIOR_STAFF'] } } },
        select: { workDate: true },
      }),
      prisma.leaveRequest.findMany({
        where: { status: 'APPROVED', startDate: { gte: today.date, lte: upcomingEnd }, requester: { ...scopedEmployee } },
        orderBy: { startDate: 'asc' }, take: 6,
        select: { id: true, type: true, startDate: true, endDate: true, days: true, requester: { select: { firstName: true, lastName: true, jobTitle: true } } },
      }),
    ]);
    const attendanceByDate = new Map();
    for (const row of attendanceRows) {
      const key = dayKey(row.workDate);
      attendanceByDate.set(key, (attendanceByDate.get(key) ?? 0) + 1);
    }
    const attendanceTrend = [];
    for (let day = new Date(weekStart); day <= today.date; day.setUTCDate(day.getUTCDate() + 1)) {
      const key = dayKey(day);
      attendanceTrend.push({ date: key, count: attendanceByDate.get(key) ?? 0, scheduled: office.workingDays.includes(day.getUTCDay() || 7) });
    }
    response.team = {
      activePeople,
      presentToday,
      onLeaveToday,
      pendingLeave,
      pendingAccounts,
      attendanceTrend,
      upcomingLeave: upcomingLeave.map((request) => ({
        id: request.id, type: request.type, days: request.days,
        startDate: dayKey(request.startDate), endDate: dayKey(request.endDate), employee: request.requester,
      })),
      period: { from: dayKey(monthStart), to: today.key },
    };
  }

  res.setHeader('Cache-Control', 'no-store');
  res.json(response);
}));

export default router;
