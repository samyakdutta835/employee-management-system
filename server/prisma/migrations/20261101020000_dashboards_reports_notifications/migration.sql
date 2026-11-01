CREATE TYPE "NotificationType" AS ENUM (
  'ACCOUNT_REQUESTED',
  'ACCOUNT_APPROVED',
  'ACCOUNT_REJECTED',
  'LEAVE_REQUESTED',
  'LEAVE_CANCELLED',
  'LEAVE_APPROVED',
  'LEAVE_DECLINED'
);

CREATE TABLE "Notification" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "type" "NotificationType" NOT NULL,
  "title" VARCHAR(140) NOT NULL,
  "message" VARCHAR(500) NOT NULL,
  "href" VARCHAR(160),
  "entityType" VARCHAR(64),
  "entityId" VARCHAR(128),
  "readAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Notification_userId_readAt_createdAt_idx"
ON "Notification"("userId", "readAt", "createdAt");

ALTER TABLE "Notification"
ADD CONSTRAINT "Notification_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
