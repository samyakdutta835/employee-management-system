ALTER TABLE "Branch" ADD COLUMN "latitude" DOUBLE PRECISION,
  ADD COLUMN "longitude" DOUBLE PRECISION,
  ADD COLUMN "geofenceRadiusMeters" INTEGER NOT NULL DEFAULT 100,
  ADD COLUMN "geofenceVersion" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Session" ADD COLUMN "locationBranchId" UUID,
  ADD COLUMN "locationVersion" INTEGER,
  ADD COLUMN "locationVerifiedAt" TIMESTAMPTZ(6);
CREATE INDEX "Session_locationVerifiedAt_idx" ON "Session"("locationVerifiedAt");
ALTER TABLE "Attendance" ADD COLUMN "locationCheckOut" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "locationReviewRequired" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "locationAwayMs" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Branch" ADD CONSTRAINT "Branch_geofence_coordinates_check" CHECK (
  ("latitude" IS NULL AND "longitude" IS NULL) OR
  ("latitude" IS NOT NULL AND "longitude" IS NOT NULL AND "latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180)
), ADD CONSTRAINT "Branch_geofence_radius_check" CHECK ("geofenceRadiusMeters" BETWEEN 50 AND 1000);
