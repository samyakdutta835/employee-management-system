ALTER TYPE "PayrollRunStatus" ADD VALUE 'PENDING_APPROVAL';
ALTER TYPE "PayrollRunStatus" ADD VALUE 'APPROVED';
CREATE TYPE "PayrollEntryPaymentStatus" AS ENUM ('PENDING', 'PAID', 'FAILED');

ALTER TABLE "User"
  ADD COLUMN "mfaSecretEnc" VARCHAR(512),
  ADD COLUMN "mfaSetupSecretEnc" VARCHAR(512),
  ADD COLUMN "mfaEnabledAt" TIMESTAMPTZ(6);

ALTER TABLE "Branch"
  ADD COLUMN "timeZone" VARCHAR(64),
  ADD COLUMN "workingDays" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
  ADD COLUMN "workDayStart" VARCHAR(5),
  ADD COLUMN "workDayEnd" VARCHAR(5),
  ADD COLUMN "annualLeaveDays" INTEGER,
  ADD COLUMN "sickLeaveDays" INTEGER;

CREATE TABLE "MfaLoginChallenge" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "tokenHash" CHAR(64) NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMPTZ(6) NOT NULL,
  "consumedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MfaLoginChallenge_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MfaLoginChallenge_tokenHash_key" ON "MfaLoginChallenge"("tokenHash");
CREATE INDEX "MfaLoginChallenge_userId_expiresAt_idx" ON "MfaLoginChallenge"("userId", "expiresAt");
ALTER TABLE "MfaLoginChallenge" ADD CONSTRAINT "MfaLoginChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "MfaRecoveryCode" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "codeHash" CHAR(64) NOT NULL,
  "usedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MfaRecoveryCode_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "MfaRecoveryCode_userId_usedAt_idx" ON "MfaRecoveryCode"("userId", "usedAt");
ALTER TABLE "MfaRecoveryCode" ADD CONSTRAINT "MfaRecoveryCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "RateLimitBucket" (
  "key" CHAR(64) NOT NULL,
  "count" INTEGER NOT NULL,
  "resetAt" TIMESTAMPTZ(6) NOT NULL,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "RateLimitBucket_pkey" PRIMARY KEY ("key")
);
CREATE INDEX "RateLimitBucket_resetAt_idx" ON "RateLimitBucket"("resetAt");

ALTER TABLE "OfficeHoliday" ADD COLUMN "branchId" UUID;
DROP INDEX "OfficeHoliday_officeId_date_idx";
DROP INDEX "OfficeHoliday_officeId_date_key";
CREATE UNIQUE INDEX "OfficeHoliday_officeId_date_global_key" ON "OfficeHoliday"("officeId", "date") WHERE "branchId" IS NULL;
CREATE UNIQUE INDEX "OfficeHoliday_branchId_date_key" ON "OfficeHoliday"("branchId", "date") WHERE "branchId" IS NOT NULL;
CREATE INDEX "OfficeHoliday_officeId_branchId_date_idx" ON "OfficeHoliday"("officeId", "branchId", "date");
ALTER TABLE "OfficeHoliday" ADD CONSTRAINT "OfficeHoliday_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PayrollRun"
  ADD COLUMN "approvedById" UUID,
  ADD COLUMN "approvedAt" TIMESTAMPTZ(6);
ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PayrollEntry"
  ADD COLUMN "paymentStatus" "PayrollEntryPaymentStatus" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "paymentReference" VARCHAR(120),
  ADD COLUMN "paymentRecordedAt" TIMESTAMPTZ(6),
  ADD COLUMN "paymentRecordedById" UUID;
ALTER TABLE "PayrollEntry" ADD CONSTRAINT "PayrollEntry_paymentRecordedById_fkey" FOREIGN KEY ("paymentRecordedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "PayrollProfileHistory" (
  "id" UUID NOT NULL,
  "profileId" UUID NOT NULL,
  "changedById" UUID NOT NULL,
  "snapshot" JSONB NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PayrollProfileHistory_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PayrollProfileHistory_profileId_createdAt_idx" ON "PayrollProfileHistory"("profileId", "createdAt");
ALTER TABLE "PayrollProfileHistory" ADD CONSTRAINT "PayrollProfileHistory_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "PayrollProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PayrollProfileHistory" ADD CONSTRAINT "PayrollProfileHistory_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
