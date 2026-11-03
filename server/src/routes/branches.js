import { Router } from 'express';
import { prisma } from '../config/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler, HttpError } from '../utils/http.js';

const router = Router();
const BRANCH_SELECT = {
  id: true,
  officeId: true,
  code: true,
  name: true,
  address: true,
  isActive: true,
  isDefault: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { employees: true } },
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

router.use(requireAuth);

function branchFields(body, partial = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Provide branch details.');
  const allowed = new Set(['code', 'name', 'address', 'isActive', 'isDefault']);
  const invalid = Object.keys(body).filter((key) => !allowed.has(key));
  if (invalid.length) throw new HttpError(400, `These branch fields cannot be changed: ${invalid.join(', ')}.`);
  if (!partial && (!Object.hasOwn(body, 'code') || !Object.hasOwn(body, 'name'))) throw new HttpError(400, 'Provide a branch code and name.');
  if (partial && !Object.keys(body).length) throw new HttpError(400, 'Choose at least one branch field to update.');

  const data = {};
  if (Object.hasOwn(body, 'code')) {
    if (typeof body.code !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{1,23}$/.test(body.code.trim())) throw new HttpError(400, 'Branch code must be 2–24 letters, numbers, hyphens, or underscores.');
    data.code = body.code.trim().toUpperCase();
  }
  if (Object.hasOwn(body, 'name')) {
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 100) throw new HttpError(400, 'Branch name must be between 1 and 100 characters.');
    data.name = body.name.trim();
  }
  if (Object.hasOwn(body, 'address')) {
    if (body.address !== null && (typeof body.address !== 'string' || body.address.trim().length > 255)) throw new HttpError(400, 'Branch address must be 255 characters or fewer.');
    data.address = typeof body.address === 'string' ? body.address.trim() || null : null;
  }
  for (const field of ['isActive', 'isDefault']) {
    if (Object.hasOwn(body, field)) {
      if (typeof body[field] !== 'boolean') throw new HttpError(400, `${field} must be true or false.`);
      data[field] = body[field];
    }
  }
  if (data.isDefault && data.isActive === false) throw new HttpError(400, 'An inactive branch cannot be the default branch.');
  return data;
}

function validId(id, label) {
  if (!UUID.test(id)) throw new HttpError(400, `${label} is invalid.`);
}

router.get('/', asyncHandler(async (req, res) => {
  const where = { officeId: req.auth.user.officeId };
  if (req.auth.user.role !== 'PROPRIETOR') where.id = req.auth.user.branchId;
  const branches = await prisma.branch.findMany({ where, select: BRANCH_SELECT, orderBy: [{ isDefault: 'desc' }, { name: 'asc' }] });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ branches });
}));

router.post('/', requireRole('PROPRIETOR'), asyncHandler(async (req, res) => {
  const data = branchFields(req.body);
  const branch = await prisma.$transaction(async (tx) => {
    if (data.isDefault) await tx.branch.updateMany({ where: { officeId: req.auth.user.officeId, isDefault: true }, data: { isDefault: false } });
    const created = await tx.branch.create({
      data: { ...data, officeId: req.auth.user.officeId },
      select: BRANCH_SELECT,
    });
    await tx.auditLog.create({ data: { actorId: req.auth.user.id, action: 'BRANCH_CREATED', targetType: 'Branch', targetId: created.id, details: { code: created.code, name: created.name } } });
    return created;
  }).catch((error) => {
    if (error.code === 'P2002') throw new HttpError(409, 'That branch code is already in use.', 'BRANCH_CODE_IN_USE');
    throw error;
  });
  res.status(201).json({ branch });
}));

router.patch('/:id', requireRole('PROPRIETOR'), asyncHandler(async (req, res) => {
  validId(req.params.id, 'Branch id');
  const data = branchFields(req.body, true);
  const existing = await prisma.branch.findFirst({ where: { id: req.params.id, officeId: req.auth.user.officeId }, select: { id: true, isDefault: true, isActive: true } });
  if (!existing) throw new HttpError(404, 'Branch was not found.');
  if (existing.isDefault && data.isDefault === false) throw new HttpError(409, 'Choose another branch as the default before clearing this one.', 'DEFAULT_BRANCH_REQUIRED');
  if (existing.isDefault && data.isActive === false) throw new HttpError(409, 'Choose another branch as the default before deactivating this one.', 'DEFAULT_BRANCH_REQUIRED');
  if (data.isDefault && !existing.isActive && data.isActive !== true) throw new HttpError(409, 'Reactivate this branch before making it the default.', 'DEFAULT_BRANCH_MUST_BE_ACTIVE');

  if (data.isActive === false && existing.isActive) {
    const assignedUsers = await prisma.user.count({ where: { branchId: existing.id } });
    if (assignedUsers) throw new HttpError(409, 'Move all assigned accounts to another branch before deactivating this branch.', 'BRANCH_HAS_USERS');
  }

  try {
    const branch = await prisma.$transaction(async (tx) => {
      if (data.isDefault) await tx.branch.updateMany({ where: { officeId: req.auth.user.officeId, isDefault: true, id: { not: existing.id } }, data: { isDefault: false } });
      const updated = await tx.branch.update({ where: { id: existing.id }, data, select: BRANCH_SELECT });
      await tx.auditLog.create({ data: { actorId: req.auth.user.id, action: 'BRANCH_UPDATED', targetType: 'Branch', targetId: updated.id, details: { changedFields: Object.keys(data) } } });
      return updated;
    });
    res.json({ branch });
  } catch (error) {
    if (error.code === 'P2002') throw new HttpError(409, 'That branch code is already in use.', 'BRANCH_CODE_IN_USE');
    throw error;
  }
}));

router.patch('/employees/:employeeId/assignment', requireRole('PROPRIETOR'), asyncHandler(async (req, res) => {
  validId(req.params.employeeId, 'Employee id');
  const branchId = req.body?.branchId;
  validId(branchId, 'Branch id');
  const [employee, branch] = await Promise.all([
    prisma.user.findFirst({ where: { id: req.params.employeeId, officeId: req.auth.user.officeId }, select: { id: true, role: true, branchId: true } }),
    prisma.branch.findFirst({ where: { id: branchId, officeId: req.auth.user.officeId, isActive: true }, select: { id: true, name: true } }),
  ]);
  if (!employee || employee.role === 'PROPRIETOR') throw new HttpError(404, 'Employee account was not found.');
  if (!branch) throw new HttpError(400, 'Choose an active branch in your office.');
  if (employee.branchId === branch.id) return res.json({ assigned: true, branch });

  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({ where: { id: employee.id }, data: { branchId: branch.id }, select: { id: true, firstName: true, lastName: true } });
    await tx.auditLog.create({
      data: {
        actorId: req.auth.user.id,
        action: 'EMPLOYEE_BRANCH_ASSIGNED',
        targetType: 'User',
        targetId: user.id,
        details: { previousBranchId: employee.branchId, branchId: branch.id },
      },
    });
    return user;
  });
  res.json({ employee: updated, branch });
}));

export default router;
