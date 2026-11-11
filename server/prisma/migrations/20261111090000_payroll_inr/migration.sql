CREATE TYPE "PayrollRunStatus" AS ENUM ('DRAFT', 'FINALIZED', 'PAID');
CREATE TYPE "PayrollItemKind" AS ENUM ('EARNING', 'DEDUCTION');
CREATE TYPE "PayrollItemSource" AS ENUM ('BASE', 'RECURRING', 'ADJUSTMENT');

CREATE TABLE "PayrollProfile" (
    "id" UUID NOT NULL,
    "officeId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "monthlyBase" DECIMAL(12,2) NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "PayrollProfile_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PayrollProfileComponent" (
    "id" UUID NOT NULL,
    "profileId" UUID NOT NULL,
    "kind" "PayrollItemKind" NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PayrollProfileComponent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PayrollRun" (
    "id" UUID NOT NULL,
    "officeId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "status" "PayrollRunStatus" NOT NULL DEFAULT 'DRAFT',
    "createdById" UUID NOT NULL,
    "finalizedById" UUID,
    "paidById" UUID,
    "finalizedAt" TIMESTAMPTZ(6),
    "paidAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "PayrollRun_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PayrollEntry" (
    "id" UUID NOT NULL,
    "payrollRunId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "employeeName" VARCHAR(161) NOT NULL,
    "employeeCode" VARCHAR(32),
    "monthlyBase" DECIMAL(12,2) NOT NULL,
    "grossEarnings" DECIMAL(12,2) NOT NULL,
    "totalDeductions" DECIMAL(12,2) NOT NULL,
    "netPay" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "PayrollEntry_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PayrollEntryItem" (
    "id" UUID NOT NULL,
    "entryId" UUID NOT NULL,
    "kind" "PayrollItemKind" NOT NULL,
    "source" "PayrollItemSource" NOT NULL DEFAULT 'ADJUSTMENT',
    "name" VARCHAR(80) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PayrollEntryItem_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PayrollProfile_userId_key" ON "PayrollProfile"("userId");
CREATE INDEX "PayrollProfile_officeId_idx" ON "PayrollProfile"("officeId");
CREATE INDEX "PayrollProfileComponent_profileId_sortOrder_idx" ON "PayrollProfileComponent"("profileId", "sortOrder");
CREATE UNIQUE INDEX "PayrollRun_branchId_periodStart_key" ON "PayrollRun"("branchId", "periodStart");
CREATE INDEX "PayrollRun_officeId_periodStart_idx" ON "PayrollRun"("officeId", "periodStart");
CREATE INDEX "PayrollRun_branchId_status_periodStart_idx" ON "PayrollRun"("branchId", "status", "periodStart");
CREATE UNIQUE INDEX "PayrollEntry_payrollRunId_userId_key" ON "PayrollEntry"("payrollRunId", "userId");
CREATE INDEX "PayrollEntry_userId_createdAt_idx" ON "PayrollEntry"("userId", "createdAt");
CREATE INDEX "PayrollEntryItem_entryId_sortOrder_idx" ON "PayrollEntryItem"("entryId", "sortOrder");

ALTER TABLE "PayrollProfile"
ADD CONSTRAINT "PayrollProfile_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "PayrollProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
ADD CONSTRAINT "PayrollProfile_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PayrollProfileComponent"
ADD CONSTRAINT "PayrollProfileComponent_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "PayrollProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PayrollRun"
ADD CONSTRAINT "PayrollRun_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "PayrollRun_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
ADD CONSTRAINT "PayrollRun_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
ADD CONSTRAINT "PayrollRun_finalizedById_fkey" FOREIGN KEY ("finalizedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
ADD CONSTRAINT "PayrollRun_paidById_fkey" FOREIGN KEY ("paidById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PayrollEntry"
ADD CONSTRAINT "PayrollEntry_payrollRunId_fkey" FOREIGN KEY ("payrollRunId") REFERENCES "PayrollRun"("id") ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "PayrollEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PayrollEntryItem"
ADD CONSTRAINT "PayrollEntryItem_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "PayrollEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TYPE "StaffPermission" ADD VALUE 'MANAGE_PAYROLL';
