import { prisma } from '../config/prisma.js';
import { HttpError, asyncHandler } from '../utils/http.js';
import { clearSessionCookie, hashSessionToken, SESSION_COOKIE } from '../utils/sessions.js';
import { endLocationSession, locationSessionValid } from '../services/geofence.js';

export const requireAuth = asyncHandler(async (req, res, next) => {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token || token.length > 128) throw new HttpError(401, 'Please sign in to continue.', 'AUTH_REQUIRED');

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    include: {
      user: {
        include: {
          office: true,
          branch: true,
          permissionGrants: { select: { permission: true } },
        },
      },
    },
  });

  if (!session || session.revokedAt || session.expiresAt <= new Date() || session.user.accountStatus !== 'ACTIVE') {
    if (session && !session.revokedAt) {
      if (session.locationVerifiedAt) await endLocationSession(session, 'SESSION_EXPIRED');
      else await prisma.session.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
    }
    clearSessionCookie(res);
    throw new HttpError(401, 'Your session has expired. Please sign in again.', 'SESSION_EXPIRED');
  }

  if (session.user.role !== 'PROPRIETOR' && !locationSessionValid(session, session.user)) {
    await endLocationSession(session, 'LOCATION_SESSION_EXPIRED');
    clearSessionCookie(res);
    throw new HttpError(401, 'Your office location could not be verified. Sign in again at your branch.', 'LOCATION_SESSION_EXPIRED');
  }

  req.auth = { sessionId: session.id, user: session.user, session };
  next();
});

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.auth?.user || !roles.includes(req.auth.user.role)) return next(new HttpError(403, 'You do not have permission to do that.', 'FORBIDDEN'));
    next();
  };
}

export function requirePermission(permission) {
  return (req, _res, next) => {
    const user = req.auth?.user;
    const granted = user?.role === 'PROPRIETOR' || (user?.role === 'SENIOR_STAFF' && user.permissionGrants?.some((grant) => grant.permission === permission));
    if (!granted) return next(new HttpError(403, 'You do not have permission to do that.', 'FORBIDDEN'));
    next();
  };
}
