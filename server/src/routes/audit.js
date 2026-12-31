import { Router } from 'express';
import { prisma } from '../config/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler, HttpError } from '../utils/http.js';

const router = Router();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const categories = {
  payroll: ['PAYROLL_'], attendance: ['ATTENDANCE_'], leave: ['LEAVE_'],
  accounts: ['ACCOUNT_', 'PROPRIETOR_', 'PASSWORD_', 'STAFF_', 'EMPLOYEE_', 'MFA_'],
  office: ['OFFICE_', 'BRANCH_', 'HOLIDAY_', 'POLICY_', 'ANNOUNCEMENT_'],
};

router.use(requireAuth, requireRole('PROPRIETOR'));
router.get('/', asyncHandler(async (req, res) => {
  const { category, cursor } = req.query;
  if (category !== undefined && (typeof category !== 'string' || !Object.hasOwn(categories, category))) {
    throw new HttpError(400, 'Unknown audit category.');
  }
  if (cursor !== undefined && (typeof cursor !== 'string' || !uuid.test(cursor))) throw new HttpError(400, 'Invalid audit cursor.');
  const scope = { OR: [
    { actor: { is: { officeId: req.auth.user.officeId } } },
    { actorId: null, action: 'PROPRIETOR_INITIALIZED', targetId: req.auth.user.id },
  ] };
  const where = { ...scope, ...(category ? { AND: [{ OR: categories[category].map((prefix) => ({ action: { startsWith: prefix } })) }] } : {}) };
  if (cursor && !await prisma.auditLog.findFirst({ where: { ...where, id: cursor }, select: { id: true } })) {
    throw new HttpError(400, 'Audit cursor was not found.');
  }
  const rows = await prisma.auditLog.findMany({
    where, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}), take: 51,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { id: true, action: true, targetType: true, createdAt: true, actor: { select: { firstName: true, lastName: true } } },
  });
  const hasMore = rows.length > 50;
  const entries = rows.slice(0, 50).map((row) => ({ ...row, actor: row.actor ? `${row.actor.firstName} ${row.actor.lastName}` : 'System' }));
  res.setHeader('Cache-Control', 'no-store');
  res.json({ entries, nextCursor: hasMore ? entries.at(-1).id : null });
}));

export default router;
