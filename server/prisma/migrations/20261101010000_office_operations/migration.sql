ALTER TABLE "LeaveRequest"
ADD COLUMN "days" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "daysByYear" JSONB NOT NULL DEFAULT '{}'::jsonb;

WITH yearly_days AS (
  SELECT
    request."id",
    EXTRACT(YEAR FROM work_day.day)::INTEGER AS work_year,
    COUNT(*)::INTEGER AS day_count
  FROM "LeaveRequest" AS request
  JOIN "User" AS requester ON requester."id" = request."userId"
  JOIN "Office" AS office ON office."id" = requester."officeId"
  CROSS JOIN LATERAL generate_series(
    request."startDate"::TIMESTAMP,
    request."endDate"::TIMESTAMP,
    INTERVAL '1 day'
  ) AS work_day(day)
  WHERE EXTRACT(ISODOW FROM work_day.day)::INTEGER = ANY(office."workingDays")
  GROUP BY request."id", EXTRACT(YEAR FROM work_day.day)::INTEGER
), yearly_totals AS (
  SELECT
    "id",
    SUM(day_count)::INTEGER AS total_days,
    jsonb_object_agg(work_year::TEXT, day_count) AS days_by_year
  FROM yearly_days
  GROUP BY "id"
)
UPDATE "LeaveRequest" AS request
SET "days" = yearly_totals.total_days,
    "daysByYear" = yearly_totals.days_by_year
FROM yearly_totals
WHERE request."id" = yearly_totals."id";

ALTER TABLE "LeaveRequest"
ADD CONSTRAINT "LeaveRequest_days_positive" CHECK ("days" > 0);

CREATE TABLE "OfficeHoliday" (
  "id" UUID NOT NULL,
  "officeId" UUID NOT NULL,
  "date" DATE NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "description" VARCHAR(500),
  "createdById" UUID,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "OfficeHoliday_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OfficeAnnouncement" (
  "id" UUID NOT NULL,
  "officeId" UUID NOT NULL,
  "title" VARCHAR(140) NOT NULL,
  "body" TEXT NOT NULL,
  "publishedAt" TIMESTAMPTZ(6),
  "expiresOn" DATE,
  "createdById" UUID,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "OfficeAnnouncement_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OfficePolicy" (
  "id" UUID NOT NULL,
  "officeId" UUID NOT NULL,
  "title" VARCHAR(140) NOT NULL,
  "category" VARCHAR(32) NOT NULL DEFAULT 'GENERAL',
  "body" TEXT NOT NULL,
  "publishedAt" TIMESTAMPTZ(6),
  "createdById" UUID,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "OfficePolicy_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "OfficeHoliday_officeId_date_key" ON "OfficeHoliday"("officeId", "date");
CREATE INDEX "OfficeHoliday_officeId_date_idx" ON "OfficeHoliday"("officeId", "date");
CREATE INDEX "OfficeAnnouncement_officeId_publishedAt_idx" ON "OfficeAnnouncement"("officeId", "publishedAt");
CREATE INDEX "OfficeAnnouncement_officeId_expiresOn_idx" ON "OfficeAnnouncement"("officeId", "expiresOn");
CREATE INDEX "OfficePolicy_officeId_publishedAt_idx" ON "OfficePolicy"("officeId", "publishedAt");
CREATE INDEX "OfficePolicy_officeId_category_idx" ON "OfficePolicy"("officeId", "category");

ALTER TABLE "OfficeHoliday"
ADD CONSTRAINT "OfficeHoliday_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "OfficeHoliday_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "OfficeAnnouncement"
ADD CONSTRAINT "OfficeAnnouncement_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "OfficeAnnouncement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "OfficePolicy"
ADD CONSTRAINT "OfficePolicy_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "Office"("id") ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "OfficePolicy_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
