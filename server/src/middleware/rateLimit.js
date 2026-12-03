import { createHmac } from 'node:crypto';
import { prisma } from '../config/prisma.js';

const localBuckets = new Map();

export function rateLimitKey(req, secret = process.env.RATE_LIMIT_PEPPER || process.env.OTP_PEPPER || 'sctc-rate-limit-development-key') {
  const address = String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 128);
  return createHmac('sha256', secret).update(`${address}:${req.baseUrl}${req.path}`).digest('hex');
}

export function rateLimit({ windowMs = 15 * 60 * 1000, max = 10, message = 'Too many attempts. Please try again later.' } = {}) {
  return async (req, res, next) => {
    const now = Date.now();
    const pepper = process.env.RATE_LIMIT_PEPPER || process.env.OTP_PEPPER;
    if (!pepper && process.env.NODE_ENV === 'production') {
      return res.status(503).json({ error: 'Security controls are temporarily unavailable. Please retry shortly.', code: 'RATE_LIMIT_UNAVAILABLE' });
    }
    const key = rateLimitKey(req, pepper || 'sctc-rate-limit-development-key');
    let count;
    let resetAt;
    try {
      const rows = await prisma.$queryRaw`
        INSERT INTO "RateLimitBucket" ("key", "count", "resetAt", "updatedAt")
        VALUES (${key}, 1, now() + (${windowMs} * interval '1 millisecond'), now())
        ON CONFLICT ("key") DO UPDATE SET
          "count" = CASE WHEN "RateLimitBucket"."resetAt" <= now() THEN 1 ELSE "RateLimitBucket"."count" + 1 END,
          "resetAt" = CASE WHEN "RateLimitBucket"."resetAt" <= now() THEN now() + (${windowMs} * interval '1 millisecond') ELSE "RateLimitBucket"."resetAt" END,
          "updatedAt" = now()
        RETURNING "count", "resetAt"
      `;
      count = Number(rows[0].count);
      resetAt = new Date(rows[0].resetAt).getTime();
      if (Math.random() < 0.001) {
        try { await prisma.$executeRaw`DELETE FROM "RateLimitBucket" WHERE "key" IN (SELECT "key" FROM "RateLimitBucket" WHERE "resetAt" < now() LIMIT 1000)`; } catch { /* Expired buckets can be cleaned up on a later request. */ }
      }
    } catch (error) {
      if (process.env.NODE_ENV === 'production') return res.status(503).json({ error: 'Security controls are temporarily unavailable. Please retry shortly.', code: 'RATE_LIMIT_UNAVAILABLE' });
      let bucket = localBuckets.get(key);
      if (!bucket || bucket.resetAt <= now) bucket = { count: 0, resetAt: now + windowMs };
      count = ++bucket.count;
      resetAt = bucket.resetAt;
      localBuckets.set(key, bucket);
    }

    res.setHeader('RateLimit-Limit', max);
    res.setHeader('RateLimit-Remaining', Math.max(0, max - count));
    res.setHeader('RateLimit-Reset', Math.ceil(resetAt / 1000));
    if (count > max) return res.status(429).json({ error: message, code: 'RATE_LIMITED' });
    next();
  };
}
