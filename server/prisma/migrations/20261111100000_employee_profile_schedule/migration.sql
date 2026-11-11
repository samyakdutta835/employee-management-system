ALTER TABLE "User"
  ADD COLUMN "gender" VARCHAR(24),
  ADD COLUMN "dateOfBirth" DATE,
  ADD COLUMN "retirementDate" DATE,
  ADD COLUMN "dutyStart" VARCHAR(5),
  ADD COLUMN "dutyEnd" VARCHAR(5);

-- Weekdays use ISO numbering: Monday=1 through Sunday=7.
-- Keep six scheduled days and close the office every Thursday.
UPDATE "Office"
SET "workingDays" = ARRAY[1, 2, 3, 5, 6, 7],
    "workDayStart" = '09:00',
    "workDayEnd" = '19:00';
