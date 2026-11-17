-- Daily workshop planning and parts staging.
CREATE TYPE "StagingKitStatus" AS ENUM ('PENDING', 'PARTIAL', 'READY');

ALTER TABLE "TenantSettings"
ADD COLUMN "timeZone" TEXT NOT NULL DEFAULT 'Europe/Madrid';

ALTER TABLE "WorkOrderServiceLabor"
ADD COLUMN "plannedDate" DATE,
ADD COLUMN "plannedPosition" INTEGER,
ADD COLUMN "completedAt" TIMESTAMP(3),
ADD COLUMN "completedByUserId" TEXT;

ALTER TABLE "TimeEntry"
ADD COLUMN "workOrderServiceLaborId" TEXT;

CREATE TABLE "WorkshopBoardDay" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "date" DATE NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WorkshopBoardDay_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StagingSlot" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "StagingSlot_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WorkOrderStagingAssignment" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "workOrderId" TEXT NOT NULL,
  "stagingSlotId" TEXT NOT NULL,
  "kitStatus" "StagingKitStatus" NOT NULL DEFAULT 'PENDING',
  "needsReview" BOOLEAN NOT NULL DEFAULT false,
  "pickupNote" TEXT,
  "pickupNotedAt" TIMESTAMP(3),
  "pickupByUserId" TEXT,
  "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "releasedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WorkOrderStagingAssignment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WorkshopBoardDay_tenantId_date_key"
ON "WorkshopBoardDay"("tenantId", "date");
CREATE INDEX "WorkshopBoardDay_tenantId_date_idx"
ON "WorkshopBoardDay"("tenantId", "date");

CREATE UNIQUE INDEX "StagingSlot_tenantId_code_key"
ON "StagingSlot"("tenantId", "code");
CREATE INDEX "StagingSlot_tenantId_isActive_code_idx"
ON "StagingSlot"("tenantId", "isActive", "code");

CREATE INDEX "WorkOrderServiceLabor_tenantId_plannedDate_mechanicId_plannedPosition_idx"
ON "WorkOrderServiceLabor"("tenantId", "plannedDate", "mechanicId", "plannedPosition");
CREATE INDEX "WorkOrderServiceLabor_tenantId_completedAt_idx"
ON "WorkOrderServiceLabor"("tenantId", "completedAt");
CREATE INDEX "TimeEntry_tenantId_workOrderServiceLaborId_idx"
ON "TimeEntry"("tenantId", "workOrderServiceLaborId");
CREATE INDEX "WorkOrderStagingAssignment_tenantId_workOrderId_releasedAt_idx"
ON "WorkOrderStagingAssignment"("tenantId", "workOrderId", "releasedAt");
CREATE INDEX "WorkOrderStagingAssignment_tenantId_stagingSlotId_releasedAt_idx"
ON "WorkOrderStagingAssignment"("tenantId", "stagingSlotId", "releasedAt");
CREATE INDEX "WorkOrderStagingAssignment_tenantId_needsReview_idx"
ON "WorkOrderStagingAssignment"("tenantId", "needsReview");

-- Prisma cannot express conditional uniqueness. These indexes guarantee that
-- a work order and a physical slot can each have only one active assignment.
CREATE UNIQUE INDEX "WorkOrderStagingAssignment_one_active_per_work_order"
ON "WorkOrderStagingAssignment"("tenantId", "workOrderId")
WHERE "releasedAt" IS NULL;
CREATE UNIQUE INDEX "WorkOrderStagingAssignment_one_active_per_slot"
ON "WorkOrderStagingAssignment"("tenantId", "stagingSlotId")
WHERE "releasedAt" IS NULL;

ALTER TABLE "WorkOrderServiceLabor"
ADD CONSTRAINT "WorkOrderServiceLabor_completedByUserId_fkey"
FOREIGN KEY ("completedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TimeEntry"
ADD CONSTRAINT "TimeEntry_workOrderServiceLaborId_fkey"
FOREIGN KEY ("workOrderServiceLaborId") REFERENCES "WorkOrderServiceLabor"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WorkshopBoardDay"
ADD CONSTRAINT "WorkshopBoardDay_tenantId_fkey"
FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StagingSlot"
ADD CONSTRAINT "StagingSlot_tenantId_fkey"
FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkOrderStagingAssignment"
ADD CONSTRAINT "WorkOrderStagingAssignment_tenantId_fkey"
FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkOrderStagingAssignment"
ADD CONSTRAINT "WorkOrderStagingAssignment_workOrderId_fkey"
FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkOrderStagingAssignment"
ADD CONSTRAINT "WorkOrderStagingAssignment_stagingSlotId_fkey"
FOREIGN KEY ("stagingSlotId") REFERENCES "StagingSlot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WorkOrderStagingAssignment"
ADD CONSTRAINT "WorkOrderStagingAssignment_pickupByUserId_fkey"
FOREIGN KEY ("pickupByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
