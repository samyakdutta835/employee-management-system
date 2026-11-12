-- Rename the existing default branch in place so all employee, attendance,
-- leave, and payroll relationships remain attached to the same branch row.
UPDATE "Branch"
SET "name" = 'SCTC Bandel Branch', "updatedAt" = CURRENT_TIMESTAMP
WHERE "code" = 'MAIN' AND "isDefault" = true;

UPDATE "Office"
SET "name" = 'SCTC', "updatedAt" = CURRENT_TIMESTAMP
WHERE "slug" = 'main-office';
