import { Router } from 'express';
import { prisma } from '../config/prisma.js';
import { requireAuth, requirePermission, requireRole } from '../middleware/auth.js';
import { asyncHandler, HttpError } from '../utils/http.js';

const router = Router();
const SETTINGS_FIELDS = ['name', 'timeZone', 'workingDays', 'workDayStart', 'workDayEnd', 'annualLeaveDays', 'sickLeaveDays'];
const POLICY_CATEGORIES = ['GENERAL', 'ATTENDANCE', 'LEAVE', 'WORKPLACE', 'SECURITY'];
const CONTENT_SELECT = {
  id: true,
  title: true,
  body: true,
  publishedAt: true,
  createdById: true,
  createdAt: true,
  updatedAt: true,
  createdBy: { select: { firstName: true, lastName: true } },
};

router.use(requireAuth);

function canManage(user) {
  return user.role === 'PROPRIETOR' || user.permissionGrants?.some((grant) => grant.permission === 'MANAGE_OFFICE_SETTINGS');
}

function dateKey(date) {
  return date.toISOString().slice(0, 10);
}

function parseDate(value, label = 'Date') {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new HttpError(400, `${label} must use YYYY-MM-DD format.`);
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || dateKey(date) !== value) throw new HttpError(400, `${label} is not a valid calendar date.`);
  return date;
}

function officeToday(timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return parseDate(`${fields.year}-${fields.month}-${fields.day}`, 'Office date');
}

function requireRecordId(id) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) throw new HttpError(400, 'Record id is invalid.');
}

function writeAudit(tx, actorId, action, targetType, targetId, details) {
  return tx.auditLog.create({ data: { actorId, action, targetType, targetId, details } });
}

function validateTime(value, label) {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new HttpError(400, `${label} must use 24-hour HH:MM format.`);
  return value;
}

function officeSettingsInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Provide office settings.');
  const invalid = Object.keys(body).filter((key) => !SETTINGS_FIELDS.includes(key));
  if (invalid.length) throw new HttpError(400, `These office settings cannot be changed: ${invalid.join(', ')}.`);
  if (!Object.keys(body).length) throw new HttpError(400, 'Choose at least one office setting to update.');

  const data = {};
  if (Object.hasOwn(body, 'name')) {
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 120) throw new HttpError(400, 'Office name must be between 1 and 120 characters.');
    data.name = body.name.trim();
  }
  if (Object.hasOwn(body, 'timeZone')) {
    if (typeof body.timeZone !== 'string' || body.timeZone.length > 64) throw new HttpError(400, 'Choose a valid office timezone.');
    try { new Intl.DateTimeFormat('en-US', { timeZone: body.timeZone }); } catch { throw new HttpError(400, 'Choose a valid office timezone.'); }
    data.timeZone = body.timeZone;
  }
  if (Object.hasOwn(body, 'workingDays')) {
    if (!Array.isArray(body.workingDays) || !body.workingDays.length || body.workingDays.some((day) => !Number.isInteger(day) || day < 1 || day > 7) || new Set(body.workingDays).size !== body.workingDays.length) {
      throw new HttpError(400, 'Select at least one unique working day from Monday through Sunday.');
    }
    if (body.workingDays.includes(4)) throw new HttpError(400, 'Thursday is the weekly office holiday and cannot be a scheduled workday.');
    data.workingDays = [...body.workingDays].sort((a, b) => a - b);
  }
  if (Object.hasOwn(body, 'workDayStart')) data.workDayStart = validateTime(body.workDayStart, 'Workday start');
  if (Object.hasOwn(body, 'workDayEnd')) data.workDayEnd = validateTime(body.workDayEnd, 'Workday end');
  if (Object.hasOwn(body, 'annualLeaveDays')) {
    if (!Number.isInteger(body.annualLeaveDays) || body.annualLeaveDays < 0 || body.annualLeaveDays > 366) throw new HttpError(400, 'Annual leave allowance must be between 0 and 366 days.');
    data.annualLeaveDays = body.annualLeaveDays;
  }
  if (Object.hasOwn(body, 'sickLeaveDays')) {
    if (!Number.isInteger(body.sickLeaveDays) || body.sickLeaveDays < 0 || body.sickLeaveDays > 366) throw new HttpError(400, 'Sick leave allowance must be between 0 and 366 days.');
    data.sickLeaveDays = body.sickLeaveDays;
  }
  return data;
}

function validateHolidayFields(body, partial = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Provide holiday details.');
  const allowed = new Set(['date', 'name', 'description', 'branchId']);
  const invalid = Object.keys(body).filter((key) => !allowed.has(key));
  if (invalid.length) throw new HttpError(400, `These holiday fields cannot be changed: ${invalid.join(', ')}.`);
  if (!partial && (!Object.hasOwn(body, 'date') || !Object.hasOwn(body, 'name'))) throw new HttpError(400, 'Provide a holiday date and name.');
  if (partial && !Object.keys(body).length) throw new HttpError(400, 'Choose at least one holiday field to update.');

  const data = {};
  if (Object.hasOwn(body, 'date')) data.date = parseDate(body.date, 'Holiday date');
  if (Object.hasOwn(body, 'name')) {
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 120) throw new HttpError(400, 'Holiday name must be between 1 and 120 characters.');
    data.name = body.name.trim();
  }
  if (Object.hasOwn(body, 'description')) {
    if (body.description !== null && typeof body.description !== 'string') throw new HttpError(400, 'Holiday description must be text.');
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    if (description.length > 500) throw new HttpError(400, 'Holiday description must be 500 characters or fewer.');
    data.description = description || null;
  }
  if (Object.hasOwn(body, 'branchId')) {
    if (body.branchId !== null && (typeof body.branchId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.branchId))) throw new HttpError(400, 'Choose a valid branch for this holiday.');
    data.branchId = body.branchId;
  }
  return data;
}

function validateContent(body, kind, current, timeZone) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Provide content details.');
  const allowed = kind === 'announcement' ? ['title', 'body', 'published', 'expiresOn'] : ['title', 'body', 'published', 'category'];
  const invalid = Object.keys(body).filter((key) => !allowed.includes(key));
  if (invalid.length) throw new HttpError(400, `These content fields cannot be changed: ${invalid.join(', ')}.`);
  if (!current && (!Object.hasOwn(body, 'title') || !Object.hasOwn(body, 'body'))) throw new HttpError(400, 'Provide a title and body.');
  if (current && !Object.keys(body).length) throw new HttpError(400, 'Choose at least one content field to update.');

  const data = {};
  if (Object.hasOwn(body, 'title')) {
    if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 140) throw new HttpError(400, 'Title must be between 1 and 140 characters.');
    data.title = body.title.trim();
  }
  if (Object.hasOwn(body, 'body')) {
    if (typeof body.body !== 'string' || !body.body.trim() || body.body.trim().length > 20_000) throw new HttpError(400, 'Body must be between 1 and 20,000 characters.');
    data.body = body.body.trim();
  }
  if (Object.hasOwn(body, 'published') && typeof body.published !== 'boolean') throw new HttpError(400, 'Published must be true or false.');
  if (Object.hasOwn(body, 'published')) {
    data.publishedAt = body.published ? (current?.publishedAt ?? new Date()) : null;
  } else if (current) {
    data.publishedAt = current.publishedAt;
  } else {
    data.publishedAt = null;
  }

  if (kind === 'announcement') {
    if (Object.hasOwn(body, 'expiresOn')) data.expiresOn = body.expiresOn === null || body.expiresOn === '' ? null : parseDate(body.expiresOn, 'Expiry date');
    else if (!current) data.expiresOn = null;
    const expiry = Object.hasOwn(data, 'expiresOn') ? data.expiresOn : current?.expiresOn;
    if (data.publishedAt && expiry && expiry < officeToday(timeZone)) throw new HttpError(400, 'Published announcements must expire today or later.');
  } else {
    if (Object.hasOwn(body, 'category')) {
      if (!POLICY_CATEGORIES.includes(body.category)) throw new HttpError(400, 'Choose a valid policy category.');
      data.category = body.category;
    } else if (!current) {
      data.category = 'GENERAL';
    }
  }
  return data;
}

function contentFilter(req, kind, timeZone) {
  const managed = canManage(req.auth.user);
  const status = req.query.status ?? (managed ? 'ALL' : 'PUBLISHED');
  const validStatuses = ['ALL', 'DRAFT', 'PUBLISHED', ...(kind === 'announcement' ? ['EXPIRED'] : [])];
  if (!validStatuses.includes(status)) throw new HttpError(400, 'Choose a valid content status filter.');
  if (!managed && status !== 'PUBLISHED') throw new HttpError(403, 'You do not have permission to view unpublished content.', 'FORBIDDEN');

  const where = { officeId: req.auth.user.officeId };
  const today = officeToday(timeZone);
  if (status === 'DRAFT') where.publishedAt = null;
  if (status === 'PUBLISHED') {
    where.publishedAt = { not: null };
    if (kind === 'announcement') where.OR = [{ expiresOn: null }, { expiresOn: { gte: today } }];
  }
  if (status === 'EXPIRED') {
    where.publishedAt = { not: null };
    where.expiresOn = { lt: today };
  }
  return where;
}

async function listContent(req, kind) {
  const office = await prisma.office.findUnique({ where: { id: req.auth.user.officeId }, select: { timeZone: true } });
  if (!office) throw new HttpError(404, 'The office was not found.');
  const where = contentFilter(req, kind, office.timeZone);
  if (kind === 'announcement') {
    const records = await prisma.officeAnnouncement.findMany({ where, include: { createdBy: { select: { firstName: true, lastName: true } } }, orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }], take: 200 });
    return records;
  }
  const records = await prisma.officePolicy.findMany({ where, include: { createdBy: { select: { firstName: true, lastName: true } } }, orderBy: [{ publishedAt: 'desc' }, { category: 'asc' }, { title: 'asc' }], take: 200 });
  return records;
}

async function createContent(req, kind) {
  const office = await prisma.office.findUnique({ where: { id: req.auth.user.officeId }, select: { timeZone: true } });
  if (!office) throw new HttpError(404, 'The office was not found.');
  const data = validateContent(req.body, kind, null, office.timeZone);
  const payload = { ...data, officeId: req.auth.user.officeId, createdById: req.auth.user.id };
  return prisma.$transaction(async (tx) => {
    const record = kind === 'announcement'
      ? await tx.officeAnnouncement.create({ data: payload, include: { createdBy: { select: { firstName: true, lastName: true } } } })
      : await tx.officePolicy.create({ data: payload, include: { createdBy: { select: { firstName: true, lastName: true } } } });
    await writeAudit(tx, req.auth.user.id, `${kind.toUpperCase()}_CREATED`, kind === 'announcement' ? 'OfficeAnnouncement' : 'OfficePolicy', record.id, { published: Boolean(record.publishedAt), title: record.title });
    return record;
  });
}

async function updateContent(req, kind) {
  requireRecordId(req.params.id);
  const office = await prisma.office.findUnique({ where: { id: req.auth.user.officeId }, select: { timeZone: true } });
  if (!office) throw new HttpError(404, 'The office was not found.');
  const model = kind === 'announcement' ? prisma.officeAnnouncement : prisma.officePolicy;
  const current = await model.findFirst({ where: { id: req.params.id, officeId: req.auth.user.officeId } });
  if (!current) throw new HttpError(404, 'That office content was not found.');
  const data = validateContent(req.body, kind, current, office.timeZone);
  const record = await prisma.$transaction(async (tx) => {
    const updated = kind === 'announcement'
      ? await tx.officeAnnouncement.update({ where: { id: current.id }, data, include: { createdBy: { select: { firstName: true, lastName: true } } } })
      : await tx.officePolicy.update({ where: { id: current.id }, data, include: { createdBy: { select: { firstName: true, lastName: true } } } });
    await writeAudit(tx, req.auth.user.id, `${kind.toUpperCase()}_UPDATED`, kind === 'announcement' ? 'OfficeAnnouncement' : 'OfficePolicy', updated.id, { published: Boolean(updated.publishedAt), title: updated.title });
    return updated;
  });
  return record;
}

async function deleteContent(req, kind) {
  requireRecordId(req.params.id);
  const modelName = kind === 'announcement' ? 'OfficeAnnouncement' : 'OfficePolicy';
  return prisma.$transaction(async (tx) => {
    const current = kind === 'announcement'
      ? await tx.officeAnnouncement.findFirst({ where: { id: req.params.id, officeId: req.auth.user.officeId }, select: { id: true, title: true } })
      : await tx.officePolicy.findFirst({ where: { id: req.params.id, officeId: req.auth.user.officeId }, select: { id: true, title: true } });
    if (!current) throw new HttpError(404, 'That office content was not found.');
    if (kind === 'announcement') await tx.officeAnnouncement.delete({ where: { id: current.id } });
    else await tx.officePolicy.delete({ where: { id: current.id } });
    await writeAudit(tx, req.auth.user.id, `${kind.toUpperCase()}_DELETED`, modelName, current.id, { title: current.title });
    return current;
  });
}

router.get('/settings', asyncHandler(async (req, res) => {
  const office = await prisma.office.findUnique({
    where: { id: req.auth.user.officeId },
    select: { id: true, name: true, timeZone: true, workingDays: true, workDayStart: true, workDayEnd: true, annualLeaveDays: true, sickLeaveDays: true },
  });
  if (!office) throw new HttpError(404, 'The office settings were not found.');
  res.setHeader('Cache-Control', 'no-store');
  res.json({ settings: office, canManage: canManage(req.auth.user) });
}));

router.patch('/settings', requireRole('PROPRIETOR'), asyncHandler(async (req, res) => {
  const data = officeSettingsInput(req.body);
  const previous = await prisma.office.findUnique({ where: { id: req.auth.user.officeId }, select: Object.fromEntries(SETTINGS_FIELDS.map((field) => [field, true])) });
  if (!previous) throw new HttpError(404, 'The office settings were not found.');
  const next = { ...previous, ...data };
  if (next.workDayStart >= next.workDayEnd) throw new HttpError(400, 'Workday start must be earlier than workday end.');
  const updated = await prisma.$transaction(async (tx) => {
    const settings = await tx.office.update({ where: { id: req.auth.user.officeId }, data, select: { id: true, name: true, timeZone: true, workingDays: true, workDayStart: true, workDayEnd: true, annualLeaveDays: true, sickLeaveDays: true } });
    await writeAudit(tx, req.auth.user.id, 'OFFICE_SETTINGS_UPDATED', 'Office', settings.id, { previous, updated: settings });
    return settings;
  });
  res.json({ settings: updated });
}));

router.get('/holidays', asyncHandler(async (req, res) => {
  const office = await prisma.office.findUnique({ where: { id: req.auth.user.officeId }, select: { timeZone: true } });
  if (!office) throw new HttpError(404, 'The office was not found.');
  const year = Number(req.query.year ?? officeToday(office.timeZone).getUTCFullYear());
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new HttpError(400, 'Choose a calendar year between 2000 and 2100.');
  let selectedBranchId = req.query.branchId || '';
  if (req.auth.user.role !== 'PROPRIETOR') selectedBranchId = req.auth.user.branchId;
  if (selectedBranchId) {
    const branch = await prisma.branch.findFirst({ where: { id: selectedBranchId, officeId: req.auth.user.officeId }, select: { id: true } });
    if (!branch) throw new HttpError(404, 'Branch was not found.');
  }
  const holidays = await prisma.officeHoliday.findMany({
    where: { officeId: req.auth.user.officeId, date: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) }, ...(selectedBranchId ? { OR: [{ branchId: null }, { branchId: selectedBranchId }] } : {}) },
    include: { branch: { select: { id: true, name: true } } },
    orderBy: { date: 'asc' },
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ holidays: holidays.map((holiday) => ({ ...holiday, date: dateKey(holiday.date) })), year, canManage: canManage(req.auth.user) });
}));

router.post('/holidays', requirePermission('MANAGE_OFFICE_SETTINGS'), asyncHandler(async (req, res) => {
  const data = validateHolidayFields(req.body);
  if (data.branchId) {
    const branch = await prisma.branch.findFirst({ where: { id: data.branchId, officeId: req.auth.user.officeId }, select: { id: true } });
    if (!branch) throw new HttpError(400, 'Choose a branch in your office.');
  }
  try {
    const holiday = await prisma.$transaction(async (tx) => {
      const created = await tx.officeHoliday.create({ data: { ...data, officeId: req.auth.user.officeId, createdById: req.auth.user.id } });
      await writeAudit(tx, req.auth.user.id, 'OFFICE_HOLIDAY_CREATED', 'OfficeHoliday', created.id, { date: dateKey(created.date), name: created.name });
      return created;
    });
    res.status(201).json({ holiday: { ...holiday, date: dateKey(holiday.date) } });
  } catch (error) {
    if (error.code === 'P2002') throw new HttpError(409, 'A holiday is already set for that office date.', 'HOLIDAY_DATE_IN_USE');
    throw error;
  }
}));

router.patch('/holidays/:id', requirePermission('MANAGE_OFFICE_SETTINGS'), asyncHandler(async (req, res) => {
  requireRecordId(req.params.id);
  const data = validateHolidayFields(req.body, true);
  if (data.branchId) {
    const branch = await prisma.branch.findFirst({ where: { id: data.branchId, officeId: req.auth.user.officeId }, select: { id: true } });
    if (!branch) throw new HttpError(400, 'Choose a branch in your office.');
  }
  try {
    const holiday = await prisma.$transaction(async (tx) => {
      const existing = await tx.officeHoliday.findFirst({ where: { id: req.params.id, officeId: req.auth.user.officeId } });
      if (!existing) throw new HttpError(404, 'That office holiday was not found.');
      const updated = await tx.officeHoliday.update({ where: { id: existing.id }, data });
      await writeAudit(tx, req.auth.user.id, 'OFFICE_HOLIDAY_UPDATED', 'OfficeHoliday', updated.id, { date: dateKey(updated.date), name: updated.name });
      return updated;
    });
    res.json({ holiday: { ...holiday, date: dateKey(holiday.date) } });
  } catch (error) {
    if (error.code === 'P2002') throw new HttpError(409, 'A holiday is already set for that office date.', 'HOLIDAY_DATE_IN_USE');
    throw error;
  }
}));

router.delete('/holidays/:id', requirePermission('MANAGE_OFFICE_SETTINGS'), asyncHandler(async (req, res) => {
  requireRecordId(req.params.id);
  await prisma.$transaction(async (tx) => {
    const holiday = await tx.officeHoliday.findFirst({ where: { id: req.params.id, officeId: req.auth.user.officeId }, select: { id: true, date: true, name: true } });
    if (!holiday) throw new HttpError(404, 'That office holiday was not found.');
    await tx.officeHoliday.delete({ where: { id: holiday.id } });
    await writeAudit(tx, req.auth.user.id, 'OFFICE_HOLIDAY_DELETED', 'OfficeHoliday', holiday.id, { date: dateKey(holiday.date), name: holiday.name });
  });
  res.status(204).end();
}));

router.get('/announcements', asyncHandler(async (req, res) => {
  const announcements = await listContent(req, 'announcement');
  res.setHeader('Cache-Control', 'no-store');
  res.json({ announcements });
}));

router.post('/announcements', requirePermission('MANAGE_OFFICE_SETTINGS'), asyncHandler(async (req, res) => {
  const announcement = await createContent(req, 'announcement');
  res.status(201).json({ announcement });
}));

router.patch('/announcements/:id', requirePermission('MANAGE_OFFICE_SETTINGS'), asyncHandler(async (req, res) => {
  const announcement = await updateContent(req, 'announcement');
  res.json({ announcement });
}));

router.delete('/announcements/:id', requirePermission('MANAGE_OFFICE_SETTINGS'), asyncHandler(async (req, res) => {
  await deleteContent(req, 'announcement');
  res.status(204).end();
}));

router.get('/policies', asyncHandler(async (req, res) => {
  const policies = await listContent(req, 'policy');
  res.setHeader('Cache-Control', 'no-store');
  res.json({ policies });
}));

router.post('/policies', requirePermission('MANAGE_OFFICE_SETTINGS'), asyncHandler(async (req, res) => {
  const policy = await createContent(req, 'policy');
  res.status(201).json({ policy });
}));

router.patch('/policies/:id', requirePermission('MANAGE_OFFICE_SETTINGS'), asyncHandler(async (req, res) => {
  const policy = await updateContent(req, 'policy');
  res.json({ policy });
}));

router.delete('/policies/:id', requirePermission('MANAGE_OFFICE_SETTINGS'), asyncHandler(async (req, res) => {
  await deleteContent(req, 'policy');
  res.status(204).end();
}));

export default router;
