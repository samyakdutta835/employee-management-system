import { Router } from 'express';
import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { prisma } from '../config/prisma.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { asyncHandler, HttpError, publicUser, requireFields } from '../utils/http.js';
import { hashPassword, validatePassword, verifyPassword } from '../utils/passwords.js';
import { clearSessionCookie, createSession, hashSessionToken, SESSION_COOKIE, setSessionCookie } from '../utils/sessions.js';
import { notifyUsers } from '../services/notifications.js';
import { sendEmailOtp } from '../services/emailOtp.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { createLocatedSession, endLocationSession, verifyLocation } from '../services/geofence.js';
import { decryptTotpSecret, encodeBase32, encryptTotpSecret, hashRecoveryCode, makeRecoveryCodes, newTotpSecret, verifyTotp } from '../utils/totp.js';

const router = Router();
const authLimiter = rateLimit({ max: 10, message: 'Too many sign-in attempts. Wait a little and try again.' });
const signupLimiter = rateLimit({ max: 8, message: 'Too many sign-up attempts. Please try again later.' });
const setupLimiter = rateLimit({ max: 5, message: 'Too many setup attempts. Please try again later.' });
const passwordResetLimiter = rateLimit({ max: 5, message: 'Too many password reset attempts. Please try again later.' });
const emailOtpLimiter = rateLimit({ max: 10, message: 'Too many verification code requests. Please try again later.' });
const USER_INCLUDE = { office: true, branch: true, permissionGrants: { select: { permission: true } } };
const DUMMY_PASSWORD_HASH = hashPassword('worklance-invalid-login-dummy-value');
const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_RESEND_WINDOW_MS = 15 * 60 * 1000;
const OTP_MAX_SENDS = 3;
const OTP_MAX_ATTEMPTS = 5;

function otpPepper() {
  if (process.env.OTP_PEPPER) return process.env.OTP_PEPPER;
  if (process.env.NODE_ENV === 'production') return '';
  return process.env.PROPRIETOR_SETUP_TOKEN || 'sctc-local-development-otp-pepper';
}

function hashOtp(email, purpose, code) {
  return createHmac('sha256', otpPepper()).update(`${email}\0${purpose}\0${code}`).digest('hex');
}

async function consumeOtp(tx, email, purpose, code, now) {
  const record = await tx.emailOtp.findFirst({
    where: { email, purpose, consumedAt: null, expiresAt: { gt: now }, attempts: { lt: OTP_MAX_ATTEMPTS } },
    orderBy: { createdAt: 'desc' },
  });
  if (!record) return false;

  const submittedHash = Buffer.from(hashOtp(email, purpose, code), 'hex');
  const storedHash = Buffer.from(record.codeHash, 'hex');
  const matches = submittedHash.length === storedHash.length && timingSafeEqual(submittedHash, storedHash);
  if (!matches) {
    const attempts = record.attempts + 1;
    await tx.emailOtp.updateMany({
      where: { id: record.id, consumedAt: null, attempts: record.attempts },
      data: { attempts, ...(attempts >= OTP_MAX_ATTEMPTS ? { consumedAt: now } : {}) },
    });
    return false;
  }

  const consumed = await tx.emailOtp.updateMany({
    where: { id: record.id, consumedAt: null, expiresAt: { gt: now }, attempts: { lt: OTP_MAX_ATTEMPTS } },
    data: { consumedAt: now },
  });
  return consumed.count === 1;
}

async function issueEmailOtp(email, purpose) {
  if (!otpPepper()) throw new HttpError(503, 'Email verification is not configured. Contact the proprietor.');
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) {
    throw new HttpError(503, 'Email delivery is not configured. Set RESEND_API_KEY and EMAIL_FROM on the server, then try again.', 'EMAIL_NOT_CONFIGURED');
  }

  const genericMessage = purpose === 'SIGNUP'
    ? 'If this email can be used for an account request, a verification code has been sent.'
    : 'If an active SCTC account uses that email, a verification code has been sent.';
  const user = await prisma.user.findUnique({ where: { email }, select: { firstName: true, accountStatus: true } });
  const eligible = purpose === 'SIGNUP' ? !user : user?.accountStatus === 'ACTIVE';
  if (!eligible) return { message: genericMessage };

  const now = new Date();
  const sendCount = await prisma.emailOtp.count({ where: { email, purpose, createdAt: { gte: new Date(now.getTime() - OTP_RESEND_WINDOW_MS) } } });
  if (sendCount >= OTP_MAX_SENDS) return { message: genericMessage };

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const codeHash = hashOtp(email, purpose, code);
  const expiresAt = new Date(now.getTime() + OTP_TTL_MS);
  await prisma.$transaction(async (tx) => {
    await tx.emailOtp.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 24 * 60 * 60 * 1000) } } });
    await tx.emailOtp.updateMany({ where: { email, purpose, consumedAt: null }, data: { consumedAt: now } });
    await tx.emailOtp.create({ data: { email, purpose, codeHash, expiresAt } });
  });

  try {
    await sendEmailOtp({ email, firstName: user?.firstName, code, purpose });
  } catch (error) {
    await prisma.emailOtp.updateMany({ where: { email, purpose, codeHash, consumedAt: null }, data: { consumedAt: new Date() } });
    console.error(JSON.stringify({ level: 'error', event: 'verification_email_failed', purpose, providerStatus: error.providerStatus ?? null, timestamp: new Date().toISOString() }));
    throw new HttpError(503, 'We could not send the verification email. Please try again shortly.', 'EMAIL_DELIVERY_FAILED');
  }
  return { message: 'If this email is eligible, a verification code has been sent. Check your inbox and spam folder.' };
}

router.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

router.get('/setup-status', asyncHandler(async (_req, res) => {
  const [proprietor, office] = await Promise.all([
    prisma.user.findFirst({ where: { role: 'PROPRIETOR' }, select: { id: true } }),
    prisma.office.findUnique({ where: { slug: 'main-office' }, select: { name: true } }),
  ]);
  res.json({ setupAvailable: !proprietor && (process.env.PROPRIETOR_SETUP_TOKEN?.length ?? 0) >= 32, officeName: office?.name ?? 'SCTC' });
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
  requireFields(req.body, ['firstName', 'lastName', 'email', 'password', 'emailOtp']);
  const passwordIssue = validatePassword(req.body.password);
  if (passwordIssue) throw new HttpError(400, passwordIssue, 'INVALID_PASSWORD');

  const firstName = req.body.firstName.trim();
  const lastName = req.body.lastName.trim();
  const email = req.body.email.trim().toLowerCase();
  const emailOtp = typeof req.body.emailOtp === 'string' ? req.body.emailOtp.trim() : '';
  const phone = typeof req.body.phone === 'string' ? req.body.phone.trim() || null : null;
  const jobTitle = typeof req.body.jobTitle === 'string' ? req.body.jobTitle.trim() || null : null;
  const gender = typeof req.body.gender === 'string' ? req.body.gender.trim() : '';
  const dateOfBirthText = typeof req.body.dateOfBirth === 'string' ? req.body.dateOfBirth : '';
  const dateOfBirth = /^\d{4}-\d{2}-\d{2}$/.test(dateOfBirthText) ? new Date(`${dateOfBirthText}T00:00:00.000Z`) : null;
  const validGenders = ['WOMAN', 'MAN', 'NON_BINARY', 'SELF_DESCRIBED', 'PREFER_NOT_TO_SAY'];
  if (!validGenders.includes(gender) || !dateOfBirth || Number.isNaN(dateOfBirth.getTime()) || dateOfBirth.toISOString().slice(0, 10) !== dateOfBirthText || dateOfBirth >= new Date(new Date().toISOString().slice(0, 10))) {
    throw new HttpError(400, 'Provide a valid gender and date of birth in the past.');
  }
  if (!/^\d{6}$/.test(emailOtp)) throw new HttpError(400, 'Enter the six-digit verification code sent to your email.', 'INVALID_OTP');
  if (firstName.length > 80 || lastName.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320 || phone?.length > 32 || jobTitle?.length > 100) {
    throw new HttpError(400, 'Check your name, email, phone, and job title fields.');
  }

  const office = await prisma.office.findUnique({ where: { slug: 'main-office' } });
  if (!office) throw new HttpError(503, 'The office has not been initialized. Run the database seed command first.');
  const branch = await prisma.branch.findFirst({ where: { officeId: office.id, isDefault: true, isActive: true }, select: { id: true } });
  if (!branch) throw new HttpError(503, 'The office has no active default branch. Contact the proprietor.');
  const passwordHash = await hashPassword(req.body.password);
  try {
    const result = await prisma.$transaction(async (tx) => {
      const verified = await consumeOtp(tx, email, 'SIGNUP', emailOtp, new Date());
      if (!verified) return { invalidOtp: true };
      const created = await tx.user.create({
        data: {
          officeId: office.id,
          branchId: branch.id,
          email,
          passwordHash,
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
      return { user: created };
    });
    if (result.invalidOtp) throw new HttpError(400, 'The verification code is invalid or expired. Request a new code and try again.', 'INVALID_OTP');
    res.status(201).json({ user: result.user, message: 'Your verified account request is waiting for proprietor approval.' });
  } catch (error) {
    if (error.code === 'P2002') throw new HttpError(409, 'An account with that email already exists.', 'EMAIL_IN_USE');
    throw error;
  }
}));

router.post('/email/request-otp', emailOtpLimiter, asyncHandler(async (req, res) => {
  requireFields(req.body, ['email', 'purpose']);
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const purpose = req.body.purpose;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320) throw new HttpError(400, 'Enter a valid work email address.');
  if (!['SIGNUP', 'PASSWORD_RESET'].includes(purpose)) throw new HttpError(400, 'Choose a valid verification purpose.');
  res.json(await issueEmailOtp(email, purpose));
}));

router.post('/password/forgot', passwordResetLimiter, asyncHandler(async (req, res) => {
  requireFields(req.body, ['email']);
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320) throw new HttpError(400, 'Enter a valid work email address.');
  res.json(await issueEmailOtp(email, 'PASSWORD_RESET'));
}));

router.post('/password/reset', passwordResetLimiter, asyncHandler(async (req, res) => {
  requireFields(req.body, ['email', 'otp', 'password']);
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const otp = typeof req.body.otp === 'string' ? req.body.otp.trim() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320 || !/^\d{6}$/.test(otp)) throw new HttpError(400, 'Enter a valid email and six-digit verification code.');
  const passwordIssue = validatePassword(req.body.password);
  if (passwordIssue) throw new HttpError(400, passwordIssue, 'INVALID_PASSWORD');
  const passwordHash = await hashPassword(req.body.password);
  const now = new Date();

  const reset = await prisma.$transaction(async (tx) => {
    const verified = await consumeOtp(tx, email, 'PASSWORD_RESET', otp, now);
    if (!verified) return false;
    const user = await tx.user.findUnique({ where: { email }, select: { id: true, accountStatus: true } });
    if (!user || user.accountStatus !== 'ACTIVE') return false;
    await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
    await tx.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: now } });
    await tx.emailOtp.updateMany({ where: { email, purpose: 'PASSWORD_RESET', consumedAt: null }, data: { consumedAt: now } });
    await tx.auditLog.create({ data: { actorId: user.id, action: 'PASSWORD_RESET_COMPLETED', targetType: 'User', targetId: user.id, details: { sessionsRevoked: true } } });
    return true;
  });
  if (!reset) throw new HttpError(400, 'The verification code is invalid or expired. Request a new code and try again.', 'INVALID_OTP');
  res.json({ message: 'Your password has been changed. Sign in with your new password.' });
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

  if (user.role !== 'PROPRIETOR') verifyLocation(user.branch, req.body.location);

  if (user.mfaEnabledAt && user.mfaSecretEnc) {
    const challengeToken = randomBytes(32).toString('base64url');
    await prisma.mfaLoginChallenge.create({ data: { userId: user.id, tokenHash: hashSessionToken(challengeToken), expiresAt: new Date(Date.now() + 5 * 60_000) } });
    return res.json({ mfaRequired: true, challengeToken, expiresInSeconds: 300 });
  }

  const { token } = user.role === 'PROPRIETOR' ? await createSession(user.id) : await createLocatedSession(user.id);
  setSessionCookie(res, token);
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  res.json({ user: publicUser(user) });
}));

const mfaChallengeLimiter = rateLimit({ windowMs: 5 * 60_000, max: 8, message: 'Too many verification attempts. Please sign in again later.' });
const mfaManagementLimiter = rateLimit({ windowMs: 5 * 60_000, max: 6, message: 'Too many security changes. Please try again later.' });

router.post('/mfa/challenge/verify', mfaChallengeLimiter, asyncHandler(async (req, res) => {
  requireFields(req.body, ['challengeToken', 'code']);
  const token = String(req.body.challengeToken);
  if (token.length > 128) throw new HttpError(400, 'The sign-in challenge is invalid.', 'MFA_CHALLENGE_INVALID');
  const challenge = await prisma.mfaLoginChallenge.findUnique({ where: { tokenHash: hashSessionToken(token) }, include: { user: true } });
  const now = new Date();
  if (!challenge || challenge.consumedAt || challenge.expiresAt <= now || challenge.attempts >= 5 || challenge.user.accountStatus !== 'ACTIVE' || !challenge.user.mfaSecretEnc) {
    throw new HttpError(401, 'The verification session expired. Sign in again.', 'MFA_CHALLENGE_EXPIRED');
  }
  let branch;
  if (challenge.user.role !== 'PROPRIETOR') {
    branch = await prisma.branch.findUnique({ where: { id: challenge.user.branchId } });
    verifyLocation(branch, req.body.location);
  }
  const submitted = String(req.body.code).trim();
  let valid = false;
  if (/^\d{6}$/.test(submitted)) valid = verifyTotp(decryptTotpSecret(challenge.user.mfaSecretEnc), submitted);
  if (!valid) {
    const recoveryHash = hashRecoveryCode(submitted);
    const recovery = await prisma.mfaRecoveryCode.findFirst({ where: { userId: challenge.userId, codeHash: recoveryHash, usedAt: null } });
    if (recovery) {
      const consumed = await prisma.mfaRecoveryCode.updateMany({ where: { id: recovery.id, usedAt: null }, data: { usedAt: now } });
      valid = consumed.count === 1;
    }
  }
  const consumed = await prisma.mfaLoginChallenge.updateMany({
    where: { id: challenge.id, consumedAt: null, attempts: challenge.attempts, expiresAt: { gt: now } },
    data: { attempts: { increment: 1 }, ...(valid ? { consumedAt: now } : {}) },
  });
  if (!consumed.count || !valid) throw new HttpError(401, 'That verification code is invalid or expired.', 'INVALID_MFA_CODE');
  const { token: sessionToken } = branch ? await createLocatedSession(challenge.userId) : await createSession(challenge.userId);
  setSessionCookie(res, sessionToken);
  await prisma.user.update({ where: { id: challenge.userId }, data: { lastLoginAt: now } });
  res.json({ user: publicUser(challenge.user) });
}));

router.use(requireAuth);

router.get('/mfa/status', requireRole('PROPRIETOR'), asyncHandler(async (req, res) => {
  const [activeSessions, recoveryCodes] = await Promise.all([
    prisma.session.count({ where: { userId: req.auth.user.id, revokedAt: null, expiresAt: { gt: new Date() } } }),
    prisma.mfaRecoveryCode.count({ where: { userId: req.auth.user.id, usedAt: null } }),
  ]);
  res.json({ enabled: Boolean(req.auth.user.mfaEnabledAt), enabledAt: req.auth.user.mfaEnabledAt?.toISOString() ?? null, recoveryCodesRemaining: recoveryCodes, activeSessions });
}));

router.post('/mfa/setup', requireRole('PROPRIETOR'), mfaManagementLimiter, asyncHandler(async (req, res) => {
  requireFields(req.body, ['password']);
  if (req.auth.user.mfaEnabledAt) throw new HttpError(409, 'Multi-factor authentication is already enabled.');
  if (!await verifyPassword(req.body.password, req.auth.user.passwordHash)) throw new HttpError(401, 'The current password is incorrect.', 'INVALID_CREDENTIALS');
  let secret;
  try { secret = newTotpSecret(); const encrypted = encryptTotpSecret(secret); await prisma.user.update({ where: { id: req.auth.user.id }, data: { mfaSetupSecretEnc: encrypted } }); }
  catch (error) { if (error.message.includes('MFA_ENCRYPTION_KEY')) throw new HttpError(503, 'MFA_ENCRYPTION_KEY is not configured on the server.', 'MFA_NOT_CONFIGURED'); throw error; }
  const label = encodeURIComponent(`SCTC:${req.auth.user.email}`);
  const uri = `otpauth://totp/${label}?secret=${secret}&issuer=SCTC&algorithm=SHA1&digits=6&period=30`;
  res.json({ secret, uri, message: 'Add this account to an authenticator app, then verify the six-digit code to finish setup.' });
}));

router.post('/mfa/enable', requireRole('PROPRIETOR'), mfaManagementLimiter, asyncHandler(async (req, res) => {
  requireFields(req.body, ['code']);
  const user = await prisma.user.findUnique({ where: { id: req.auth.user.id }, select: { mfaSetupSecretEnc: true, mfaEnabledAt: true } });
  if (user.mfaEnabledAt) throw new HttpError(409, 'Multi-factor authentication is already enabled.');
  if (!user.mfaSetupSecretEnc) throw new HttpError(409, 'Start MFA setup before enabling it.');
  const secret = decryptTotpSecret(user.mfaSetupSecretEnc);
  if (!verifyTotp(secret, req.body.code)) throw new HttpError(400, 'Enter the current six-digit code from your authenticator app.', 'INVALID_MFA_CODE');
  const codes = makeRecoveryCodes();
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: req.auth.user.id }, data: { mfaSecretEnc: user.mfaSetupSecretEnc, mfaSetupSecretEnc: null, mfaEnabledAt: new Date() } });
    await tx.mfaRecoveryCode.deleteMany({ where: { userId: req.auth.user.id } });
    await tx.mfaRecoveryCode.createMany({ data: codes.map((code) => ({ userId: req.auth.user.id, codeHash: hashRecoveryCode(code) })) });
    await tx.auditLog.create({ data: { actorId: req.auth.user.id, action: 'PROPRIETOR_MFA_ENABLED', targetType: 'User', targetId: req.auth.user.id } });
  });
  res.json({ enabled: true, recoveryCodes: codes, message: 'Save these recovery codes somewhere safe. They are only shown once.' });
}));

router.post('/mfa/disable', requireRole('PROPRIETOR'), mfaManagementLimiter, asyncHandler(async (req, res) => {
  requireFields(req.body, ['password', 'code']);
  const user = await prisma.user.findUnique({ where: { id: req.auth.user.id }, select: { passwordHash: true, mfaSecretEnc: true, mfaEnabledAt: true } });
  if (!user.mfaEnabledAt || !user.mfaSecretEnc) throw new HttpError(409, 'Multi-factor authentication is not enabled.');
  if (!await verifyPassword(req.body.password, user.passwordHash)) throw new HttpError(401, 'The current password is incorrect.', 'INVALID_CREDENTIALS');
  let valid = verifyTotp(decryptTotpSecret(user.mfaSecretEnc), req.body.code);
  if (!valid) {
    const hash = hashRecoveryCode(req.body.code);
    const recovery = await prisma.mfaRecoveryCode.findFirst({ where: { userId: req.auth.user.id, codeHash: hash, usedAt: null } });
    if (recovery) valid = (await prisma.mfaRecoveryCode.updateMany({ where: { id: recovery.id, usedAt: null }, data: { usedAt: new Date() } })).count === 1;
  }
  if (!valid) throw new HttpError(401, 'Enter a current authenticator or unused recovery code.', 'INVALID_MFA_CODE');
  await prisma.$transaction([
    prisma.user.update({ where: { id: req.auth.user.id }, data: { mfaSecretEnc: null, mfaSetupSecretEnc: null, mfaEnabledAt: null } }),
    prisma.mfaRecoveryCode.deleteMany({ where: { userId: req.auth.user.id } }),
    prisma.session.updateMany({ where: { userId: req.auth.user.id, id: { not: req.auth.sessionId }, revokedAt: null }, data: { revokedAt: new Date() } }),
    prisma.auditLog.create({ data: { actorId: req.auth.user.id, action: 'PROPRIETOR_MFA_DISABLED', targetType: 'User', targetId: req.auth.user.id } }),
  ]);
  res.json({ enabled: false, message: 'MFA was disabled and other active sessions were signed out.' });
}));

router.get('/sessions', asyncHandler(async (req, res) => {
  const sessions = await prisma.session.findMany({ where: { userId: req.auth.user.id, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' }, select: { id: true, createdAt: true, expiresAt: true } });
  res.json({ sessions: sessions.map((session) => ({ ...session, current: session.id === req.auth.sessionId })) });
}));

router.delete('/sessions/:id', asyncHandler(async (req, res) => {
  const changed = await prisma.session.updateMany({ where: { id: req.params.id, userId: req.auth.user.id, revokedAt: null }, data: { revokedAt: new Date() } });
  if (!changed.count) throw new HttpError(404, 'That active session was not found.');
  if (req.params.id === req.auth.sessionId) clearSessionCookie(res);
  res.status(204).end();
}));

router.post('/sessions/revoke-others', asyncHandler(async (req, res) => {
  const result = await prisma.session.updateMany({ where: { userId: req.auth.user.id, id: { not: req.auth.sessionId }, revokedAt: null }, data: { revokedAt: new Date() } });
  res.json({ revoked: result.count });
}));

router.post('/logout', asyncHandler(async (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE];
  if (token && token.length <= 128) {
    const session = await prisma.session.findUnique({ where: { tokenHash: hashSessionToken(token) } });
    if (session && !session.revokedAt) {
      if (session.locationVerifiedAt) await endLocationSession(session, 'SIGNED_OUT');
      else await prisma.session.updateMany({ where: { id: session.id, revokedAt: null }, data: { revokedAt: new Date() } });
    }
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
