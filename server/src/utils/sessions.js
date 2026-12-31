import { createHash, randomBytes } from 'node:crypto';
import { prisma } from '../config/prisma.js';

export const SESSION_COOKIE = process.env.NODE_ENV === 'production' ? '__Host-worklance_session' : 'worklance_session';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function hashSessionToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function sessionCookieOptions() {
  const secure = process.env.NODE_ENV === 'production';
  const sameSite = (process.env.COOKIE_SAME_SITE || 'lax').toLowerCase();
  return {
    httpOnly: true,
    secure,
    sameSite,
    // Keep cross-site sessions scoped to the frontend's top-level site when
    // browsers restrict third-party cookies.
    ...(secure && sameSite === 'none' ? { partitioned: true } : {}),
    path: '/',
  };
}

export function setSessionCookie(res, token) {
  const options = sessionCookieOptions();
  if (options.partitioned) res.clearCookie(SESSION_COOKIE, { ...options, partitioned: false });
  res.cookie(SESSION_COOKIE, token, {
    ...options,
    maxAge: SESSION_TTL_MS,
  });
}

export function clearSessionCookie(res) {
  const options = sessionCookieOptions();
  res.clearCookie(SESSION_COOKIE, options);
  if (options.partitioned) res.clearCookie(SESSION_COOKIE, { ...options, partitioned: false });
}

export async function createSession(userId) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  const session = await prisma.session.create({
    data: { userId, tokenHash: hashSessionToken(token), expiresAt },
    select: { id: true, expiresAt: true },
  });
  return { token, session };
}
