import { Router } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { prisma } from '../config/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { clearSessionCookie } from '../utils/sessions.js';
import { asyncHandler, HttpError } from '../utils/http.js';
import { endLocationSession, expireLocationSessions, verifyLocation } from '../services/geofence.js';
import { startAttendanceForLocatedStaff } from '../services/automaticAttendance.js';

const router = Router();

// A scheduler can revoke abandoned sessions even when the browser is closed.
router.post('/expire', asyncHandler(async (req, res) => {
  const secret = process.env.LOCATION_CRON_SECRET || '';
  const supplied = req.headers.authorization?.replace(/^Bearer /, '') || '';
  const a = Buffer.from(secret);
  const b = Buffer.from(supplied);
  if (a.length < 32 || a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpError(403, 'Forbidden.');
  res.json({ expired: await expireLocationSessions() });
}));

router.use(requireAuth);
router.post('/heartbeat', asyncHandler(async (req, res) => {
  if (req.auth.user.role === 'PROPRIETOR') return res.json({ monitoring: false });
  try { verifyLocation(req.auth.user.branch, req.body?.location); }
  catch (error) {
    // A noisy or temporarily weak GPS fix is not proof that the employee left.
    // Keep the session alive so the browser can retry with a more accurate fix.
    if (error.code === 'LOCATION_INACCURATE') throw new HttpError(409, error.message, error.code);
    await endLocationSession(req.auth.session, error.code || 'LOCATION_UNAVAILABLE');
    clearSessionCookie(res);
    throw new HttpError(401, 'Your office location could not be verified. Sign in again at your branch.', 'LOCATION_SESSION_ENDED');
  }
  const verifiedAt = new Date();
  await prisma.$transaction(async (tx) => {
    const updated = await tx.session.updateMany({ where: { id: req.auth.sessionId, revokedAt: null, locationVerifiedAt: req.auth.session.locationVerifiedAt }, data: { locationVerifiedAt: verifiedAt } });
    if (!updated.count) throw new HttpError(409, 'Location session changed. Try again.', 'LOCATION_SESSION_CHANGED');
    await startAttendanceForLocatedStaff(tx, req.auth.user, verifiedAt);
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ monitoring: true });
}));

router.post('/leave', asyncHandler(async (req, res) => {
  if (req.auth.user.role === 'PROPRIETOR') throw new HttpError(403, 'Location monitoring is not active for this account.');
  await endLocationSession(req.auth.session, 'LOCATION_UNAVAILABLE');
  clearSessionCookie(res);
  res.status(204).end();
}));

export default router;
