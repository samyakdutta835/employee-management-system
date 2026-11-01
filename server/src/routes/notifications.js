import { Router } from 'express';
import { prisma } from '../config/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler, HttpError } from '../utils/http.js';

const router = Router();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NOTIFICATION_SELECT = { id: true, type: true, title: true, message: true, href: true, entityType: true, entityId: true, readAt: true, createdAt: true };

router.use(requireAuth);

router.get('/', asyncHandler(async (req, res) => {
  const limitText = req.query.limit ?? '20';
  if (typeof limitText !== 'string' || !/^\d+$/.test(limitText) || Number(limitText) < 1 || Number(limitText) > 50) {
    throw new HttpError(400, 'Choose a notification limit between 1 and 50.');
  }
  const where = { userId: req.auth.user.id };
  if (req.query.unreadOnly === 'true') where.readAt = null;
  const [notifications, unreadCount] = await Promise.all([
    prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, take: Number(limitText), select: NOTIFICATION_SELECT }),
    prisma.notification.count({ where: { userId: req.auth.user.id, readAt: null } }),
  ]);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ notifications, unreadCount });
}));

router.post('/read-all', asyncHandler(async (req, res) => {
  const result = await prisma.notification.updateMany({ where: { userId: req.auth.user.id, readAt: null }, data: { readAt: new Date() } });
  res.json({ updated: result.count });
}));

router.patch('/:id/read', asyncHandler(async (req, res) => {
  if (!UUID.test(req.params.id)) throw new HttpError(400, 'Notification id is invalid.');
  const result = await prisma.notification.updateMany({
    where: { id: req.params.id, userId: req.auth.user.id, readAt: null },
    data: { readAt: new Date() },
  });
  const notification = await prisma.notification.findFirst({ where: { id: req.params.id, userId: req.auth.user.id }, select: NOTIFICATION_SELECT });
  if (!notification) throw new HttpError(404, 'That notification was not found.');
  res.json({ notification, changed: result.count > 0 });
}));

export default router;
