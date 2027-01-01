import { prisma } from '../config/prisma.js';
import { HttpError } from '../utils/http.js';
import { startAttendanceForLocatedStaff } from './automaticAttendance.js';

export const LOCATION_TTL_MS = 90_000;

export function maxLocationAccuracy(branch) {
  return Math.min(250, branch.geofenceRadiusMeters);
}

export function hasGeofence(branch) {
  return branch?.isActive && Number.isFinite(branch.latitude) && Number.isFinite(branch.longitude);
}

export function distanceMeters(lat1, lon1, lat2, lon2) {
  const radians = (degrees) => degrees * Math.PI / 180;
  const a = Math.sin(radians(lat2 - lat1) / 2) ** 2 + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(radians(lon2 - lon1) / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, a)));
}

export function verifyLocation(branch, location) {
  if (!hasGeofence(branch)) throw new HttpError(403, 'Your proprietor must configure your branch location before staff can sign in.', 'BRANCH_LOCATION_UNSET');
  if (!location || !Number.isFinite(location.latitude) || !Number.isFinite(location.longitude) || !Number.isFinite(location.accuracy)
    || Math.abs(location.latitude) > 90 || Math.abs(location.longitude) > 180 || location.accuracy < 0) {
    throw new HttpError(403, 'Allow location access to sign in and record attendance.', 'LOCATION_REQUIRED');
  }
  const accuracyLimit = maxLocationAccuracy(branch);
  if (location.accuracy > accuracyLimit) {
    throw new HttpError(403, `Location accuracy is about ${Math.round(location.accuracy)} m. SCTC requires ${accuracyLimit} m or better. Check device location settings and try again.`, 'LOCATION_INACCURATE');
  }
  if (distanceMeters(branch.latitude, branch.longitude, location.latitude, location.longitude) > branch.geofenceRadiusMeters) {
    throw new HttpError(403, 'You are outside your assigned branch location.', 'LOCATION_OUTSIDE');
  }
}

export function locationSessionValid(session, user, now = Date.now()) {
  return hasGeofence(user.branch) && session.locationBranchId === user.branchId
    && session.locationVersion === user.branch.geofenceVersion && session.locationVerifiedAt
    && now - session.locationVerifiedAt.getTime() < LOCATION_TTL_MS;
}

// Close at the last verified time and flag interrupted duty for human review.
async function closeAttendance(tx, userId, at) {
  const records = await tx.attendance.findMany({ where: { userId, checkOutAt: null }, select: { id: true, checkInAt: true, breakStartedAt: true, breakEndedAt: true } });
  for (const record of records) {
    const end = new Date(Math.max(record.checkInAt.getTime() + 1, at?.getTime() ?? record.checkInAt.getTime() + 1));
    // Preserve an interrupted break so it can continue when the employee returns.
    const breakFields = record.breakStartedAt && record.breakStartedAt >= end
      ? { breakStartedAt: null, breakEndedAt: null }
      : record.breakEndedAt && record.breakEndedAt > end ? { breakEndedAt: null } : {};
    const changed = await tx.attendance.updateMany({ where: { id: record.id, checkOutAt: null }, data: {
      checkOutAt: end, locationCheckOut: true, locationReviewRequired: true,
      ...breakFields,
    } });
    if (changed.count) await tx.auditLog.create({ data: { actorId: userId, action: 'ATTENDANCE_LOCATION_CHECKOUT', targetType: 'Attendance', targetId: record.id, details: { lastVerifiedAt: end.toISOString(), reviewRequired: true, previousBreakStart: record.breakStartedAt?.toISOString() ?? null, previousBreakEnd: record.breakEndedAt?.toISOString() ?? null } } });
  }
}

export async function endLocationSession(session, reason) {
  return prisma.$transaction(async (tx) => {
    const timedOut = ['LOCATION_TIMEOUT', 'LOCATION_SESSION_EXPIRED'].includes(reason);
    const changed = await tx.session.updateMany({ where: { id: session.id, revokedAt: null, ...(timedOut ? { locationVerifiedAt: session.locationVerifiedAt } : {}) }, data: { revokedAt: new Date() } });
    if (!changed.count) return false;
    const current = await tx.session.findUnique({ where: { id: session.id }, select: { locationVerifiedAt: true } });
    await closeAttendance(tx, session.userId, current.locationVerifiedAt);
    await tx.auditLog.create({ data: { actorId: session.userId, action: 'ACCOUNT_LOCATION_SESSION_ENDED', targetType: 'Session', targetId: session.id, details: { reason } } });
    return true;
  });
}

export async function createLocatedSession(userId) {
  const { randomBytes } = await import('node:crypto');
  const { hashSessionToken, SESSION_TTL_MS } = await import('../utils/sessions.js');
  const token = randomBytes(32).toString('base64url');
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    // Lock the user while replacing any previous staff session.
    await tx.user.update({ where: { id: userId }, data: { lastLoginAt: now } });
    const user = await tx.user.findUnique({ where: { id: userId }, include: { office: true, branch: true } });
    if (!user?.branch || !user.office) throw new HttpError(409, 'Your office or branch is unavailable. Contact the proprietor.');
    const previous = await tx.session.findMany({ where: { userId, revokedAt: null, expiresAt: { gt: now } }, select: { id: true, locationVerifiedAt: true } });
    let last = null;
    if (previous.length) {
      await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });
      last = previous.map((s) => s.locationVerifiedAt).filter(Boolean).sort((a, b) => b - a)[0] ?? null;
    }
    await closeAttendance(tx, userId, last);
    await tx.session.create({ data: { userId, tokenHash: hashSessionToken(token), expiresAt: new Date(now.getTime() + SESSION_TTL_MS), locationBranchId: user.branch.id, locationVersion: user.branch.geofenceVersion, locationVerifiedAt: now } });
    await startAttendanceForLocatedStaff(tx, user, now);
  });
  return { token };
}

export async function expireLocationSessions() {
  const sessions = await prisma.session.findMany({ where: { revokedAt: null, locationVerifiedAt: { lt: new Date(Date.now() - LOCATION_TTL_MS) } }, select: { id: true, userId: true, locationVerifiedAt: true } });
  let count = 0;
  for (const session of sessions) if (await endLocationSession(session, 'LOCATION_TIMEOUT')) count++;
  return count;
}
