import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis;

export const prisma = globalForPrisma.worklancePrisma ?? new PrismaClient();

if (process.env.NODE_ENV !== 'production') globalForPrisma.worklancePrisma = prisma;
