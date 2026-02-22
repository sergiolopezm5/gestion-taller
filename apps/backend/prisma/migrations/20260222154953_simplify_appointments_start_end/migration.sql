/*
  Warnings:

  - You are about to drop the column `date` on the `Appointment` table. All the data in the column will be lost.
  - You are about to drop the column `durationMinutes` on the `Appointment` table. All the data in the column will be lost.
  - You are about to drop the column `startTime` on the `Appointment` table. All the data in the column will be lost.
  - Added the required column `endAt` to the `Appointment` table without a default value. This is not possible if the table is not empty.
  - Added the required column `startAt` to the `Appointment` table without a default value. This is not possible if the table is not empty.

*/
-- 1) Add new columns as nullable first (required for non-empty tables)
ALTER TABLE "Appointment"
ADD COLUMN     "customerContactName" TEXT,
ADD COLUMN     "customerContactPhone" TEXT,
ADD COLUMN     "endAt" TIMESTAMP(3),
ADD COLUMN     "startAt" TIMESTAMP(3),
ADD COLUMN     "vehiclePlateText" TEXT;

-- 2) Backfill from old columns before dropping them
-- Assumption: previous date + startTime represented the intended local schedule time.
UPDATE "Appointment"
SET
  "startAt" = (("date"::text || ' ' || COALESCE("startTime", '09:00'))::timestamp),
  "endAt" = (("date"::text || ' ' || COALESCE("startTime", '09:00'))::timestamp)
            + (COALESCE("durationMinutes", 60) * INTERVAL '1 minute')
WHERE "startAt" IS NULL OR "endAt" IS NULL;

-- 3) Make required
ALTER TABLE "Appointment"
  ALTER COLUMN "startAt" SET NOT NULL,
  ALTER COLUMN "endAt" SET NOT NULL;

-- 4) Drop old indexes if generated against old columns (adjust names if needed)
-- Prisma may generate these names automatically; verify in generated SQL.
DROP INDEX IF EXISTS "Appointment_tenantId_date_idx";
DROP INDEX IF EXISTS "Appointment_tenantId_resourceId_date_idx";

-- 5) Drop old columns
ALTER TABLE "Appointment"
  DROP COLUMN "date",
  DROP COLUMN "startTime",
  DROP COLUMN "durationMinutes";

-- CreateIndex
CREATE INDEX "Appointment_tenantId_startAt_idx" ON "Appointment"("tenantId", "startAt");

-- CreateIndex
CREATE INDEX "Appointment_tenantId_resourceId_startAt_idx" ON "Appointment"("tenantId", "resourceId", "startAt");
