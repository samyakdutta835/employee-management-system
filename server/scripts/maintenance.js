import 'dotenv/config';
import { prisma } from '../src/config/prisma.js';

// Dry-run by default. Keep business records and audit history intact.
const apply = process.argv.includes('--apply');
const days = Number(process.env.READ_NOTIFICATION_RETENTION_DAYS || 180);
if (!Number.isInteger(days) || days < 30 || days > 3650) throw new Error('Retention must be between 30 and 3650 days.');
if (apply && process.env.MAINTENANCE_CONFIRM !== 'expired-data-only') throw new Error('Set MAINTENANCE_CONFIRM=expired-data-only to apply cleanup.');
const now = Date.now();
const before = (days) => new Date(now - days * 86_400_000);
const jobs = [
  ['sessions', prisma.session, { OR: [{ expiresAt: { lt: before(30) } }, { revokedAt: { lt: before(30) } }] }],
  ['emailOtps', prisma.emailOtp, { expiresAt: { lt: before(1) } }],
  ['mfaChallenges', prisma.mfaLoginChallenge, { expiresAt: { lt: before(1) } }],
  ['rateLimitBuckets', prisma.rateLimitBucket, { resetAt: { lt: before(1) } }],
  ['readNotifications', prisma.notification, { readAt: { lt: before(days) } }],
];
try {
  for (const [name, model, where] of jobs) {
    const count = apply ? (await model.deleteMany({ where })).count : await model.count({ where });
    console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry-run', table: name, count }));
  }
} finally {
  await prisma.$disconnect();
}
