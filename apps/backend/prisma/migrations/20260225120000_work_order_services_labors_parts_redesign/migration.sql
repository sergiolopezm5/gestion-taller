-- AlterEnum
ALTER TYPE "InventoryMovementReason" ADD VALUE IF NOT EXISTS 'WORKORDER_REVERT';

-- CreateEnum
CREATE TYPE "WorkOrderServiceStatus" AS ENUM ('DRAFT', 'IN_PROGRESS', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "WorkOrderServiceLaborStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "WorkOrderPartStockEffect" AS ENUM ('NONE', 'CONSUME');

-- Inventory decimals
ALTER TABLE "InventoryItem"
  ALTER COLUMN "onHand" TYPE DECIMAL(14,3) USING "onHand"::DECIMAL(14,3),
  ALTER COLUMN "onHand" SET DEFAULT 0,
  ALTER COLUMN "reserved" TYPE DECIMAL(14,3) USING "reserved"::DECIMAL(14,3),
  ALTER COLUMN "reserved" SET DEFAULT 0;

ALTER TABLE "InventoryMovement"
  ALTER COLUMN "deltaOnHand" TYPE DECIMAL(14,3) USING "deltaOnHand"::DECIMAL(14,3),
  ALTER COLUMN "deltaReserved" TYPE DECIMAL(14,3) USING "deltaReserved"::DECIMAL(14,3),
  ALTER COLUMN "deltaReserved" SET DEFAULT 0;

-- Drop old work order parts table (alpha data discarded intentionally)
DROP TABLE IF EXISTS "WorkOrderPart";
DROP TYPE IF EXISTS "WorkOrderPartStatus";

-- CreateTable
CREATE TABLE "WorkOrderService" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" "WorkOrderServiceStatus" NOT NULL DEFAULT 'DRAFT',
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkOrderService_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkOrderServiceLabor" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "mechanicId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" "WorkOrderServiceLaborStatus" NOT NULL DEFAULT 'PENDING',
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "estimatedMinutes" INTEGER,
    "billedMinutes" INTEGER,
    "rateSnapshot" DECIMAL(12,2),
    "discountAmount" DECIMAL(12,2),
    "subtotalSnapshot" DECIMAL(12,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkOrderServiceLabor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkOrderPart" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "serviceId" TEXT,
    "laborId" TEXT,
    "inventoryItemId" TEXT,
    "nameSnapshot" TEXT NOT NULL,
    "referenceSnapshot" TEXT,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unitPriceSnapshot" DECIMAL(12,2),
    "discountAmount" DECIMAL(12,2),
    "subtotalSnapshot" DECIMAL(12,2),
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "stockEffect" "WorkOrderPartStockEffect" NOT NULL DEFAULT 'NONE',
    "inventoryMovementId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkOrderPart_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WorkOrderService_tenantId_workOrderId_idx" ON "WorkOrderService"("tenantId", "workOrderId");
CREATE INDEX "WorkOrderService_tenantId_workOrderId_position_idx" ON "WorkOrderService"("tenantId", "workOrderId", "position");

-- CreateIndex
CREATE INDEX "WorkOrderServiceLabor_tenantId_workOrderId_idx" ON "WorkOrderServiceLabor"("tenantId", "workOrderId");
CREATE INDEX "WorkOrderServiceLabor_tenantId_serviceId_idx" ON "WorkOrderServiceLabor"("tenantId", "serviceId");

-- CreateIndex
CREATE INDEX "WorkOrderPart_tenantId_idx" ON "WorkOrderPart"("tenantId");
CREATE INDEX "WorkOrderPart_tenantId_workOrderId_idx" ON "WorkOrderPart"("tenantId", "workOrderId");
CREATE INDEX "WorkOrderPart_tenantId_serviceId_idx" ON "WorkOrderPart"("tenantId", "serviceId");
CREATE INDEX "WorkOrderPart_tenantId_inventoryItemId_idx" ON "WorkOrderPart"("tenantId", "inventoryItemId");

-- AddForeignKey
ALTER TABLE "WorkOrderService" ADD CONSTRAINT "WorkOrderService_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WorkOrderService" ADD CONSTRAINT "WorkOrderService_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderServiceLabor" ADD CONSTRAINT "WorkOrderServiceLabor_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WorkOrderServiceLabor" ADD CONSTRAINT "WorkOrderServiceLabor_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WorkOrderServiceLabor" ADD CONSTRAINT "WorkOrderServiceLabor_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "WorkOrderService"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WorkOrderServiceLabor" ADD CONSTRAINT "WorkOrderServiceLabor_mechanicId_fkey" FOREIGN KEY ("mechanicId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderPart" ADD CONSTRAINT "WorkOrderPart_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WorkOrderPart" ADD CONSTRAINT "WorkOrderPart_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WorkOrderPart" ADD CONSTRAINT "WorkOrderPart_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "WorkOrderService"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WorkOrderPart" ADD CONSTRAINT "WorkOrderPart_laborId_fkey" FOREIGN KEY ("laborId") REFERENCES "WorkOrderServiceLabor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WorkOrderPart" ADD CONSTRAINT "WorkOrderPart_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WorkOrderPart" ADD CONSTRAINT "WorkOrderPart_inventoryMovementId_fkey" FOREIGN KEY ("inventoryMovementId") REFERENCES "InventoryMovement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
