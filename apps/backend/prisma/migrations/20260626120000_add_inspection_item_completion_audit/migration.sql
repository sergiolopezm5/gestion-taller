-- Add per-item completion audit fields for work order inspections.
ALTER TABLE "WorkOrderInspectionItem"
ADD COLUMN "completedAt" TIMESTAMP(3),
ADD COLUMN "completedById" TEXT;

CREATE INDEX "WorkOrderInspectionItem_tenantId_completedById_idx"
ON "WorkOrderInspectionItem"("tenantId", "completedById");

ALTER TABLE "WorkOrderInspectionItem"
ADD CONSTRAINT "WorkOrderInspectionItem_completedById_fkey"
FOREIGN KEY ("completedById") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
