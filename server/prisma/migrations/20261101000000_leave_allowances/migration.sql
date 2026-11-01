ALTER TABLE "Office"
ADD COLUMN "annualLeaveDays" INTEGER NOT NULL DEFAULT 20,
ADD COLUMN "sickLeaveDays" INTEGER NOT NULL DEFAULT 10;

ALTER TABLE "Office"
ADD CONSTRAINT "Office_annualLeaveDays_range" CHECK ("annualLeaveDays" BETWEEN 0 AND 366),
ADD CONSTRAINT "Office_sickLeaveDays_range" CHECK ("sickLeaveDays" BETWEEN 0 AND 366);
