-- AlterEnum
ALTER TYPE "DocumentType" ADD VALUE IF NOT EXISTS 'WORK_ORDER';

-- AlterTable
ALTER TABLE "WorkOrder" ADD COLUMN "internalNumber" TEXT;

-- Backfill work-order internal numbering by tenant/year in createdAt order
WITH numbered AS (
  SELECT
    "id",
    "tenantId",
    EXTRACT(YEAR FROM "createdAt")::INTEGER AS "year",
    ROW_NUMBER() OVER (
      PARTITION BY "tenantId", EXTRACT(YEAR FROM "createdAt")::INTEGER
      ORDER BY "createdAt", "id"
    ) AS "seq"
  FROM "WorkOrder"
)
UPDATE "WorkOrder" AS wo
SET "internalNumber" = CONCAT(
  'RO',
  LPAD((numbered."year" % 100)::TEXT, 2, '0'),
  '-',
  LPAD(numbered."seq"::TEXT, 6, '0')
)
FROM numbered
WHERE wo."id" = numbered."id"
  AND wo."internalNumber" IS NULL;

ALTER TABLE "WorkOrder"
ALTER COLUMN "internalNumber" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "WorkOrder_tenantId_internalNumber_key" ON "WorkOrder"("tenantId", "internalNumber");
