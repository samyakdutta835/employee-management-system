import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const officeName = process.env.OFFICE_NAME?.trim() || 'SCTC';
  const timeZone = process.env.OFFICE_TIME_ZONE?.trim() || 'Asia/Kolkata';

  const office = await prisma.office.upsert({
    where: { slug: 'main-office' },
    update: { name: officeName, timeZone },
    create: { slug: 'main-office', name: officeName, timeZone },
  });

  await prisma.branch.upsert({
    where: { officeId_code: { officeId: office.id, code: 'MAIN' } },
    update: { name: 'SCTC Bandel Branch', isActive: true, isDefault: true },
    create: { officeId: office.id, code: 'MAIN', name: 'SCTC Bandel Branch', isActive: true, isDefault: true },
  });

  console.info(`Seeded office: ${office.name} (${office.id}) and default branch SCTC Bandel Branch`);
}

main()
  .catch((error) => {
    console.error('Database seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
