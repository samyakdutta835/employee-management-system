ALTER TABLE "Attendance"
  ADD COLUMN "breakStartedAt" TIMESTAMPTZ(6),
  ADD COLUMN "breakEndedAt" TIMESTAMPTZ(6);
