-- Add service note
ALTER TABLE "WorkOrderService"
  ADD COLUMN IF NOT EXISTS "note" TEXT;

-- Add labor position
ALTER TABLE "WorkOrderServiceLabor"
  ADD COLUMN IF NOT EXISTS "position" INTEGER NOT NULL DEFAULT 0;

WITH ranked_labors AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "tenantId", "serviceId"
      ORDER BY "createdAt" ASC, "id" ASC
    ) - 1 AS next_position
  FROM "WorkOrderServiceLabor"
)
UPDATE "WorkOrderServiceLabor" AS labor
SET "position" = ranked_labors.next_position
FROM ranked_labors
WHERE labor."id" = ranked_labors."id";

CREATE INDEX IF NOT EXISTS "WorkOrderServiceLabor_tenantId_serviceId_position_idx"
  ON "WorkOrderServiceLabor"("tenantId", "serviceId", "position");

-- Add part position
ALTER TABLE "WorkOrderPart"
  ADD COLUMN IF NOT EXISTS "position" INTEGER NOT NULL DEFAULT 0;

WITH ranked_parts AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "tenantId", "workOrderId", "serviceId"
      ORDER BY "createdAt" ASC, "id" ASC
    ) - 1 AS next_position
  FROM "WorkOrderPart"
)
UPDATE "WorkOrderPart" AS part
SET "position" = ranked_parts.next_position
FROM ranked_parts
WHERE part."id" = ranked_parts."id";

CREATE INDEX IF NOT EXISTS "WorkOrderPart_tenantId_workOrderId_serviceId_position_idx"
  ON "WorkOrderPart"("tenantId", "workOrderId", "serviceId", "position");
