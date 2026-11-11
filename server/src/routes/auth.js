import { Router } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { prisma } from '../config/prisma.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { asyncHandler, HttpError, publicUser, requireFields } from '../utils/http.js';
import { hashPassword, validatePassword, verifyPassword } from '../utils/passwords.js';
import { clearSessionCookie, createSession, hashSessionToken, SESSION_COOKIE, setSessionCookie } from '../utils/sessions.js';
import { notifyUsers } from '../services/notifications.js';

const router = Router();
const authLimiter = rateLimit({ max: 10, message: 'Too many sign-in attempts. Wait a little and try again.' });
const signupLimiter = rateLimit({ max: 8, message: 'Too many sign-up attempts. Please try again later.' });
const setupLimiter = rateLimit({ max: 5, message: 'Too many setup attempts. Please try again later.' });
const USER_INCLUDE = { office: true, branch: true, permissionGrants: { select: { permission: true } } };
const DUMMY_PASSWORD_HASH = hashPassword('worklance-invalid-login-dummy-value');

router.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

router.get('/setup-status', asyncHandler(async (_req, res) => {
  const [proprietor, office] = await Promise.all([
    prisma.user.findFirst({ where: { role: 'PROPRIETOR' }, select: { id: true } }),
    prisma.office.findUnique({ where: { slug: 'main-office' }, select: { name: true } }),
  ]);
  res.json({ setupAvailable: !proprietor && (process.env.PROPRIETOR_SETUP_TOKEN?.length ?? 0) >= 32, officeName: office?.name ?? 'Worklance Main Office' });
}));

router.post('/setup-proprietor', setupLimiter, asyncHandler(async (req, res) => {
  requireFields(req.body, ['setupToken', 'firstName', 'lastName', 'email', 'password']);
  const expected = process.env.PROPRIETOR_SETUP_TOKEN || '';
  const supplied = req.body.setupToken;
  const expectedBytes = Buffer.from(expected);
  const suppliedBytes = Buffer.from(supplied);
  if (expectedBytes.length < 32 || expectedBytes.length !== suppliedBytes.length || !timingSafeEqual(expectedBytes, suppliedBytes)) {
    throw new HttpError(403, 'The setup key is invalid.', 'INVALID_SETUP_KEY');
  }
  const existingProprietor = await prisma.user.findFirst({ where: { role: 'PROPRIETOR' }, select: { id: true } });
  if (existingProprietor) throw new HttpError(409, 'The proprietor account is already set up.', 'SETUP_ALREADY_USED');
  const passwordIssue = validatePassword(req.body.password);
  if (passwordIssue) throw new HttpError(400, passwordIssue, 'INVALID_PASSWORD');

  const firstName = req.body.firstName.trim();
  const lastName = req.body.lastName.trim();
  const email = req.body.email.trim().toLowerCase();
  if (firstName.length > 80 || lastName.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320) {
    throw new HttpError(400, 'Enter a valid name and email address.');
  }

  const office = await prisma.office.findUnique({ where: { slug: 'main-office' } });
  if (!office) throw new HttpError(503, 'The office has not been initialized. Run the database seed command first.');
  const branch = await prisma.branch.findFirst({ where: { officeId: office.id, isDefault: true, isActive: true } });
  if (!branch) throw new HttpError(503, 'The office has no active default branch. Run the database seed command first.');
  const passwordHash = await hashPassword(req.body.password);
  let user;
  try {
    user = await prisma.user.create({
      data: {
        officeId: office.id,
        branchId: branch.id,
        email,
        passwordHash,
        firstName,
        lastName,
        role: 'PROPRIETOR',
        accountStatus: 'ACTIVE',
        approvedAt: new Date(),
      },
      include: USER_INCLUDE,
    });
  } catch (error) {
    if (error.code === 'P2002') {
      const target = error.meta?.target;
      const targetText = Array.isArray(target) ? target.join(' ') : String(target ?? '');
      const ownerExists = /role|proprietor/i.test(targetText)
        || await prisma.user.findFirst({ where: { role: 'PROPRIETOR' }, select: { id: true } });
      if (ownerExists) throw new HttpError(409, 'The proprietor account is already set up.', 'SETUP_ALREADY_USED');
      throw new HttpError(409, 'That email address is already registered.', 'EMAIL_IN_USE');
    }
    if (error.code === 'P2003' || error.code === 'P2010') throw new HttpError(409, 'The proprietor account is already set up.', 'SETUP_ALREADY_USED');
    throw error;
  }

  await prisma.auditLog.create({ data: { action: 'PROPRIETOR_INITIALIZED', targetType: 'User', targetId: user.id, details: { role: 'PROPRIETOR' } } });
  const { token } = await createSession(user.id);
  setSessionCookie(res, token);
  res.status(201).json({ user: publicUser(user) });
}));

router.post('/signup', signupLimiter, asyncHandler(async (req, res) => {
  requireFields(req.body, ['firstName', 'lastName', 'email', 'password']);
  const passwordIssue = validatePassword(req.body.password);
  if (passwordIssue) throw new HttpError(400, passwordIssue, 'INVALID_PASSWORD');

  const firstName = req.body.firstName.trim();
  const lastName = req.body.lastName.trim();
  const email = req.body.email.trim().toLowerCase();
  const phone = typeof req.body.phone === 'string' ? req.body.phone.trim() || null : null;
  const jobTitle = typeof req.body.jobTitle === 'string' ? req.body.jobTitle.trim() || null : null;
  const gender = typeof req.body.gender === 'string' ? req.body.gender.trim() : '';
  const dateOfBirthText = typeof req.body.dateOfBirth === 'string' ? req.body.dateOfBirth : '';
  const dateOfBirth = /^\d{4}-\d{2}-\d{2}$/.test(dateOfBirthText) ? new Date(`${dateOfBirthText}T00:00:00.000Z`) : null;
  const validGenders = ['WOMAN', 'MAN', 'NON_BINARY', 'SELF_DESCRIBED', 'PREFER_NOT_TO_SAY'];
  if (!validGenders.includes(gender) || !dateOfBirth || Number.isNaN(dateOfBirth.getTime()) || dateOfBirth.toISOString().slice(0, 10) !== dateOfBirthText || dateOfBirth >= new Date(new Date().toISOString().slice(0, 10))) {
    throw new HttpError(400, 'Provide a valid gender and date of birth in the past.');
  }
  if (firstName.length > 80 || lastName.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320 || phone?.length > 32 || jobTitle?.length > 100) {
    throw new HttpError(400, 'Check your name, email, phone, and job title fields.');
  }

  const office = await prisma.office.findUnique({ where: { slug: 'main-office' } });
  if (!office) throw new HttpError(503, 'The office has not been initialized. Run the database seed command first.');
  const branch = await prisma.branch.findFirst({ where: { officeId: office.id, isDefault: true, isActive: true }, select: { id: true } });
  if (!branch) throw new HttpError(503, 'The office has no active default branch. Contact the proprietor.');
  try {
    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          officeId: office.id,
          branchId: branch.id,
          email,
          passwordHash: await hashPassword(req.body.password),
          firstName,
          lastName,
          gender,
          dateOfBirth,
          phone,
          jobTitle,
          role: 'EMPLOYEE',
          accountStatus: 'PENDING',
        },
        select: { id: true, email: true, firstName: true, lastName: true, accountStatus: true },
      });
      const proprietors = await tx.user.findMany({ where: { officeId: office.id, role: 'PROPRIETOR', accountStatus: 'ACTIVE' }, select: { id: true } });
      await notifyUsers(tx, proprietors.map((person) => person.id), {
        type: 'ACCOUNT_REQUESTED',
        title: 'New employee request',
        message: `${firstName} ${lastName} is waiting for account approval.`,
        href: '#approvals',
        entityType: 'User',
        entityId: created.id,
      });
      return created;
    });
    res.status(201).json({ user, message: 'Your account request is waiting for proprietor approval.' });
  } catch (error) {
    if (error.code === 'P2002') throw new HttpError(409, 'An account with that email already exists.', 'EMAIL_IN_USE');
    throw error;
  }
}));

router.post('/login', authLimiter, asyncHandler(async (req, res) => {
  requireFields(req.body, ['email', 'password']);
  const email = req.body.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email }, include: USER_INCLUDE });
  if (Buffer.byteLength(req.body.password, 'utf8') > 1024) throw new HttpError(401, 'Email or password is incorrect.', 'INVALID_CREDENTIALS');
  const passwordValid = user
    ? await verifyPassword(req.body.password, user.passwordHash)
    : await verifyPassword(req.body.password, await DUMMY_PASSWORD_HASH);
  if (!user || !passwordValid) throw new HttpError(401, 'Email or password is incorrect.', 'INVALID_CREDENTIALS');
  if (user.accountStatus === 'PENDING') throw new HttpError(403, 'Your account is waiting for proprietor approval.', 'ACCOUNT_PENDING');
  if (user.accountStatus !== 'ACTIVE') throw new HttpError(403, 'This account cannot sign in. Contact your proprietor.', 'ACCOUNT_UNAVAILABLE');

  const { token } = await createSession(user.id);
  setSessionCookie(res, token);
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  res.json({ user: publicUser(user) });
}));

router.post('/logout', asyncHandler(async (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE];
  if (token && token.length <= 128) {
    await prisma.session.updateMany({
      where: { tokenHash: hashSessionToken(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  clearSessionCookie(res);
  res.status(204).end();
}));

router.get('/me', asyncHandler(async (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token || token.length > 128) throw new HttpError(401, 'Please sign in to continue.', 'AUTH_REQUIRED');
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    include: { user: { include: USER_INCLUDE } },
  });
  if (!session || session.revokedAt || session.expiresAt <= new Date() || session.user.accountStatus !== 'ACTIVE') {
    if (session && !session.revokedAt) await prisma.session.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
    clearSessionCookie(res);
    throw new HttpError(401, 'Your session has expired. Please sign in again.', 'SESSION_EXPIRED');
  }
  res.json({ user: publicUser(session.user) });
}));

export default router;
