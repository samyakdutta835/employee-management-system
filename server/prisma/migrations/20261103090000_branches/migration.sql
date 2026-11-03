-- Add branch locations and move all existing single-office users into a
-- default branch so existing records remain accessible after the migration.
CREATE TABLE "Branch" (
    "id" UUID NOT NULL,
    "officeId" UUID NOT NULL,
    "code" VARCHAR(24) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "address" VARCHAR(255),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "Branch_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Branch_officeId_code_key" ON "Branch"("officeId", "code");
CREATE UNIQUE INDEX "Branch_one_default_per_office_key" ON "Branch"("officeId") WHERE "isDefault" = true;
CREATE INDEX "Branch_officeId_isActive_name_idx" ON "Branch"("officeId", "isActive", "name");

ALTER TABLE "Branch"
ADD CONSTRAINT "Branch_officeId_fkey"
FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "Branch" ("id", "officeId", "code", "name", "isDefault", "updatedAt")
SELECT gen_random_uuid(), "id", 'MAIN', 'Main Branch', true, CURRENT_TIMESTAMP
FROM "Office";

ALTER TABLE "User" ADD COLUMN "branchId" UUID;

UPDATE "User" AS employee
SET "branchId" = branch."id"
FROM "Branch" AS branch
WHERE branch."officeId" = employee."officeId"
  AND branch."isDefault" = true;

ALTER TABLE "User" ALTER COLUMN "branchId" SET NOT NULL;
CREATE INDEX "User_officeId_branchId_accountStatus_idx" ON "User"("officeId", "branchId", "accountStatus");

ALTER TABLE "User"
ADD CONSTRAINT "User_branchId_fkey"
FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
