import { Router } from 'express';
import { prisma } from '../config/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler, HttpError } from '../utils/http.js';
import { notifyUsers } from '../services/notifications.js';

const router = Router();
const PERMISSIONS = ['MANAGE_EMPLOYEES', 'REVIEW_ATTENDANCE', 'REVIEW_LEAVE', 'MANAGE_OFFICE_SETTINGS', 'VIEW_REPORTS', 'MANAGE_PAYROLL'];

router.use(requireAuth, requireRole('PROPRIETOR'));

router.get('/pending-accounts', asyncHandler(async (req, res) => {
  const users = await prisma.user.findMany({
    where: { officeId: req.auth.user.officeId, accountStatus: 'PENDING' },
    orderBy: { createdAt: 'asc' },
    select: { id: true, email: true, firstName: true, lastName: true, phone: true, jobTitle: true, gender: true, dateOfBirth: true, createdAt: true, accountStatus: true },
  });
  res.json({ users });
}));

router.post('/accounts/:id/decision', asyncHandler(async (req, res) => {
  const { decision } = req.body ?? {};
  if (!['approve', 'reject'].includes(decision)) throw new HttpError(400, 'Choose approve or reject.');
  let monthlySalary;
  let dutyStart;
  let dutyEnd;
  let dutyBreakStart = null;
  let dutyBreakEnd = null;
  if (decision === 'approve') {
    const salaryText = String(req.body.monthlySalary ?? '');
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(salaryText) || Number(salaryText) <= 0 || Number(salaryText) > 9999999999.99) throw new HttpError(400, 'Enter a valid monthly salary in INR.');
    dutyStart = req.body.dutyStart;
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(dutyStart ?? '')) throw new HttpError(400, 'Choose a valid shift start time.');
    const [hour, minute] = dutyStart.split(':').map(Number);
    const startMinutes = hour * 60 + minute;
    const hasBreak = req.body.dutyBreakStart != null && req.body.dutyBreakStart !== '';
    if (startMinutes + (hasBreak ? 720 : 600) > 1440) throw new HttpError(400, 'Duty schedules must finish before midnight.');
    if (hasBreak) {
      dutyBreakStart = req.body.dutyBreakStart;
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(dutyBreakStart)) throw new HttpError(400, 'Choose a valid break start time.');
      const breakMinutes = Number(dutyBreakStart.slice(0, 2)) * 60 + Number(dutyBreakStart.slice(3));
      if (breakMinutes < startMinutes + 60 || breakMinutes + 120 > startMinutes + 720) throw new HttpError(400, 'The two-hour break must fall inside the 12-hour shift, with at least one duty hour before it.');
      dutyBreakEnd = `${String(Math.floor((breakMinutes + 120) / 60)).padStart(2, '0')}:${String((breakMinutes + 120) % 60).padStart(2, '0')}`;
    }
    const endMinutes = startMinutes + (hasBreak ? 720 : 600);
    dutyEnd = `${String(Math.floor(endMinutes / 60)).padStart(2, '0')}:${String(endMinutes % 60).padStart(2, '0')}`;
    monthlySalary = salaryText;
  }
  const result = await prisma.$transaction(async (tx) => {
    const pending = await tx.user.findFirst({ where: { id: req.params.id, officeId: req.auth.user.officeId, accountStatus: 'PENDING', role: 'EMPLOYEE' }, select: { id: true, officeId: true, dateOfBirth: true } });
    if (!pending) throw new HttpError(404, 'That pending account was not found or has already been reviewed.');
    const retirementDate = pending.dateOfBirth ? new Date(pending.dateOfBirth) : null;
    if (retirementDate) retirementDate.setUTCFullYear(retirementDate.getUTCFullYear() + 60);
    const updated = await tx.user.updateMany({
      where: { id: pending.id, officeId: req.auth.user.officeId, accountStatus: 'PENDING', role: 'EMPLOYEE' },
      data: {
        accountStatus: decision === 'approve' ? 'ACTIVE' : 'REJECTED',
        approvedAt: decision === 'approve' ? new Date() : null,
        approvedById: req.auth.user.id,
        ...(decision === 'approve' ? { retirementDate, dutyStart, dutyEnd, dutyBreakStart, dutyBreakEnd } : {}),
      },
    });
    if (!updated.count) throw new HttpError(404, 'That pending account was not found or has already been reviewed.');
    if (decision === 'approve') await tx.payrollProfile.create({ data: { officeId: pending.officeId, userId: pending.id, monthlyBase: monthlySalary, createdById: req.auth.user.id } });
    const account = await tx.user.findUnique({ where: { id: req.params.id }, select: { id: true, email: true, firstName: true, lastName: true, accountStatus: true } });
    await tx.auditLog.create({
      data: {
        actorId: req.auth.user.id,
        action: decision === 'approve' ? 'ACCOUNT_APPROVED' : 'ACCOUNT_REJECTED',
        targetType: 'User',
        targetId: account.id,
        details: { accountStatus: account.accountStatus },
      },
    });
    if (decision === 'approve') {
      await notifyUsers(tx, [account.id], {
        type: 'ACCOUNT_APPROVED',
        title: 'Account approved',
        message: 'Your account is approved. You can now sign in.',
        href: '#overview',
        entityType: 'User',
        entityId: account.id,
      });
    }
    return account;
  });
  res.json({ user: result });
}));

router.get('/staff', asyncHandler(async (req, res) => {
  const users = await prisma.user.findMany({
    where: { officeId: req.auth.user.officeId, role: { in: ['EMPLOYEE', 'SENIOR_STAFF'] }, accountStatus: 'ACTIVE' },
    orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    select: { id: true, firstName: true, lastName: true, email: true, role: true, permissionGrants: { select: { permission: true } } },
  });
  res.json({ users, permissions: PERMISSIONS });
}));

router.put('/staff/:id/access', asyncHandler(async (req, res) => {
  const { role, permissions } = req.body ?? {};
  if (!['EMPLOYEE', 'SENIOR_STAFF'].includes(role)) throw new HttpError(400, 'The role must be Employee or Senior staff.');
  if (!Array.isArray(permissions) || permissions.some((permission) => !PERMISSIONS.includes(permission)) || new Set(permissions).size !== permissions.length) {
    throw new HttpError(400, 'Choose valid permissions without duplicates.');
  }
  if (role === 'EMPLOYEE' && permissions.length) throw new HttpError(400, 'Employees cannot hold senior staff permissions.');

  const result = await prisma.$transaction(async (tx) => {
    const target = await tx.user.findFirst({ where: { id: req.params.id, officeId: req.auth.user.officeId }, select: { id: true, role: true, accountStatus: true } });
    if (!target || target.role === 'PROPRIETOR') throw new HttpError(404, 'That staff account was not found.');
    if (target.accountStatus !== 'ACTIVE') throw new HttpError(409, 'Only active accounts can be assigned a staff role.');
    await tx.user.update({ where: { id: target.id }, data: { role } });
    await tx.permissionGrant.deleteMany({ where: { userId: target.id } });
    if (permissions.length) {
      await tx.permissionGrant.createMany({ data: permissions.map((permission) => ({ userId: target.id, permission, grantedById: req.auth.user.id })) });
    }
    await tx.auditLog.create({
      data: {
        actorId: req.auth.user.id,
        action: 'STAFF_ACCESS_UPDATED',
        targetType: 'User',
        targetId: target.id,
        details: { previousRole: target.role, role, permissions },
      },
    });
    return tx.user.findUnique({
      where: { id: target.id },
      select: { id: true, firstName: true, lastName: true, email: true, role: true, permissionGrants: { select: { permission: true } } },
    });
  });
  res.json({ user: result });
}));

export default router;
