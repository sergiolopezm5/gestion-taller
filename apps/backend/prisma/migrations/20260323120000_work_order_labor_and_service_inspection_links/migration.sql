-- Allow OT-level extra labors without a service
ALTER TABLE "WorkOrderServiceLabor"
  ALTER COLUMN "serviceId" DROP NOT NULL;

-- Recreate FK with nullable serviceId
ALTER TABLE "WorkOrderServiceLabor"
  DROP CONSTRAINT IF EXISTS "WorkOrderServiceLabor_serviceId_fkey";

ALTER TABLE "WorkOrderServiceLabor"
  ADD CONSTRAINT "WorkOrderServiceLabor_serviceId_fkey"
  FOREIGN KEY ("serviceId") REFERENCES "WorkOrderService"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- Link work-order inspections to one or more services
CREATE TABLE "WorkOrderServiceInspectionLink" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "inspectionId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkOrderServiceInspectionLink_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WorkOrderServiceInspectionLink_tenantId_serviceId_inspectionId_key"
  ON "WorkOrderServiceInspectionLink"("tenantId", "serviceId", "inspectionId");
CREATE INDEX "WorkOrderServiceInspectionLink_tenantId_idx"
  ON "WorkOrderServiceInspectionLink"("tenantId");
CREATE INDEX "WorkOrderServiceInspectionLink_tenantId_serviceId_idx"
  ON "WorkOrderServiceInspectionLink"("tenantId", "serviceId");
CREATE INDEX "WorkOrderServiceInspectionLink_tenantId_inspectionId_idx"
  ON "WorkOrderServiceInspectionLink"("tenantId", "inspectionId");

ALTER TABLE "WorkOrderServiceInspectionLink"
  ADD CONSTRAINT "WorkOrderServiceInspectionLink_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "WorkOrderServiceInspectionLink"
  ADD CONSTRAINT "WorkOrderServiceInspectionLink_serviceId_fkey"
  FOREIGN KEY ("serviceId") REFERENCES "WorkOrderService"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WorkOrderServiceInspectionLink"
  ADD CONSTRAINT "WorkOrderServiceInspectionLink_inspectionId_fkey"
  FOREIGN KEY ("inspectionId") REFERENCES "WorkOrderInspection"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
