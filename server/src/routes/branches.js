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
  latitude: true,
  longitude: true,
  geofenceRadiusMeters: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { employees: true } },
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const OFFICE_RULE_FIELDS = ['timeZone', 'workingDays', 'workDayStart', 'workDayEnd', 'annualLeaveDays', 'sickLeaveDays'];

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

function branchSettingsInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Provide branch rules.');
  const invalid = Object.keys(body).filter((field) => !OFFICE_RULE_FIELDS.includes(field));
  if (invalid.length) throw new HttpError(400, `These branch rules cannot be changed: ${invalid.join(', ')}.`);
  if (!Object.keys(body).length) throw new HttpError(400, 'Choose at least one branch rule to update.');
  const data = {};
  for (const field of OFFICE_RULE_FIELDS) {
    if (!Object.hasOwn(body, field)) continue;
    const value = body[field];
    if (value === null) { data[field] = field === 'workingDays' ? [] : null; continue; }
    if (field === 'timeZone') {
      if (typeof value !== 'string' || value.length > 64) throw new HttpError(400, 'Choose a valid branch timezone.');
      try { new Intl.DateTimeFormat('en-US', { timeZone: value }); } catch { throw new HttpError(400, 'Choose a valid branch timezone.'); }
    } else if (field === 'workingDays') {
      if (!Array.isArray(value) || !value.length || value.some((day) => !Number.isInteger(day) || day < 1 || day > 7) || new Set(value).size !== value.length || value.includes(4)) throw new HttpError(400, 'Choose unique scheduled weekdays; Thursday is always a weekly holiday.');
      data[field] = [...value].sort((a, b) => a - b);
      continue;
    } else if (field === 'workDayStart' || field === 'workDayEnd') {
      if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new HttpError(400, `${field} must use 24-hour HH:MM format.`);
    } else if (!Number.isInteger(value) || value < 0 || value > 366) throw new HttpError(400, `${field} must be between 0 and 366 days.`);
    data[field] = value;
  }
  return data;
}

router.get('/:id/settings', asyncHandler(async (req, res, next) => {
  if (!UUID.test(req.params.id)) return next();
  const branch = await prisma.branch.findFirst({ where: { id: req.params.id, officeId: req.auth.user.officeId }, include: { office: true } });
  if (!branch) throw new HttpError(404, 'Branch was not found.');
  const effective = {
    name: branch.office.name,
    timeZone: branch.timeZone ?? branch.office.timeZone,
    workingDays: branch.workingDays.length ? branch.workingDays : branch.office.workingDays,
    workDayStart: branch.workDayStart ?? branch.office.workDayStart,
    workDayEnd: branch.workDayEnd ?? branch.office.workDayEnd,
    annualLeaveDays: branch.annualLeaveDays ?? branch.office.annualLeaveDays,
    sickLeaveDays: branch.sickLeaveDays ?? branch.office.sickLeaveDays,
  };
  res.setHeader('Cache-Control', 'no-store');
  res.json({ settings: effective, overrides: Object.fromEntries(OFFICE_RULE_FIELDS.map((field) => [field, field === 'workingDays' ? branch.workingDays.length > 0 : branch[field] !== null])), branch: { id: branch.id, name: branch.name } });
}));

router.patch('/:id/settings', requireRole('PROPRIETOR'), asyncHandler(async (req, res) => {
  validId(req.params.id, 'Branch id');
  const data = branchSettingsInput(req.body);
  const [branch, office] = await Promise.all([
    prisma.branch.findFirst({ where: { id: req.params.id, officeId: req.auth.user.officeId } }),
    prisma.office.findUnique({ where: { id: req.auth.user.officeId } }),
  ]);
  if (!branch || !office) throw new HttpError(404, 'Branch was not found.');
  const merged = { ...office, ...branch, ...data, workingDays: data.workingDays?.length ? data.workingDays : data.workingDays ? office.workingDays : branch.workingDays.length ? branch.workingDays : office.workingDays };
  if (merged.workDayStart >= merged.workDayEnd) throw new HttpError(400, 'Workday start must be earlier than workday end.');
  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.branch.update({ where: { id: branch.id }, data, select: { id: true, name: true, timeZone: true, workingDays: true, workDayStart: true, workDayEnd: true, annualLeaveDays: true, sickLeaveDays: true } });
    await tx.auditLog.create({ data: { actorId: req.auth.user.id, action: 'BRANCH_OFFICE_RULES_UPDATED', targetType: 'Branch', targetId: branch.id, details: { changedFields: Object.keys(data) } } });
    return result;
  });
  res.json({ settings: { name: office.name, timeZone: updated.timeZone ?? office.timeZone, workingDays: updated.workingDays.length ? updated.workingDays : office.workingDays, workDayStart: updated.workDayStart ?? office.workDayStart, workDayEnd: updated.workDayEnd ?? office.workDayEnd, annualLeaveDays: updated.annualLeaveDays ?? office.annualLeaveDays, sickLeaveDays: updated.sickLeaveDays ?? office.sickLeaveDays }, branch: { id: updated.id, name: updated.name } });
}));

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

router.patch('/:id/location', requireRole('PROPRIETOR'), asyncHandler(async (req, res) => {
  validId(req.params.id, 'Branch id');
  const { latitude, longitude, radiusMeters } = req.body ?? {};
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180
    || !Number.isInteger(radiusMeters) || radiusMeters < 50 || radiusMeters > 1000) {
    throw new HttpError(400, 'Provide valid latitude, longitude and a radius between 50 and 1,000 metres.');
  }
  const branch = await prisma.branch.findFirst({ where: { id: req.params.id, officeId: req.auth.user.officeId }, select: { id: true } });
  if (!branch) throw new HttpError(404, 'Branch was not found.');
  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.branch.update({ where: { id: branch.id }, data: { latitude, longitude, geofenceRadiusMeters: radiusMeters, geofenceVersion: { increment: 1 } }, select: BRANCH_SELECT });
    await tx.auditLog.create({ data: { actorId: req.auth.user.id, action: 'BRANCH_LOCATION_UPDATED', targetType: 'Branch', targetId: branch.id, details: { radiusMeters } } });
    return result;
  });
  res.json({ branch: updated });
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
