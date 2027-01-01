import { effectiveOfficeRules } from '../utils/officeRules.js';

function officeWorkDate(now, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const dateKey = `${fields.year}-${fields.month}-${fields.day}`;
  const workDate = new Date(`${dateKey}T00:00:00.000Z`);
  const weekday = workDate.getUTCDay() || 7;
  return { workDate, weekday };
}

// Start or resume attendance only after a staff login has passed branch verification.
// The function is idempotent for a work date and never reopens a normal manual checkout.
export async function startAttendanceForLocatedStaff(tx, user, now) {
  const open = await tx.attendance.findFirst({ where: { userId: user.id, checkOutAt: null }, select: { id: true } });
  if (open) return open;

  const office = effectiveOfficeRules(user.office, user.branch);
  const { workDate, weekday } = officeWorkDate(now, office.timeZone);
  if (!office.workingDays.includes(weekday)) return null;

  const holiday = await tx.officeHoliday.findFirst({
    where: {
      officeId: user.officeId,
      date: workDate,
      OR: [{ branchId: null }, { branchId: user.branchId }],
    },
    select: { id: true },
  });
  if (holiday) return null;

  const existing = await tx.attendance.findUnique({
    where: { userId_workDate: { userId: user.id, workDate } },
  });
  if (existing?.locationCheckOut && existing.checkOutAt && existing.locationReviewRequired) {
    const awayMs = existing.breakStartedAt && !existing.breakEndedAt
      ? 0
      : Math.max(0, now.getTime() - existing.checkOutAt.getTime());
    const resumed = await tx.attendance.updateMany({
      where: { id: existing.id, checkOutAt: existing.checkOutAt, locationCheckOut: true },
      data: { checkOutAt: null, locationCheckOut: false, locationAwayMs: { increment: awayMs } },
    });
    if (!resumed.count) return tx.attendance.findUnique({ where: { id: existing.id }, select: { id: true } });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: 'ATTENDANCE_LOCATION_RESUMED',
        targetType: 'Attendance',
        targetId: existing.id,
        details: { awayMs, resumedAt: now.toISOString(), source: 'LOCATION_SIGN_IN' },
      },
    });
    return { id: existing.id };
  }
  if (existing) return existing;

  return tx.attendance.upsert({
    where: { userId_workDate: { userId: user.id, workDate } },
    create: { userId: user.id, workDate, checkInAt: now },
    update: {},
    select: { id: true },
  });
}
