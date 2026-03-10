-- CreateEnum
DO $$
BEGIN
  CREATE TYPE "PurchaseRequestStatus" AS ENUM ('DRAFT', 'REQUESTED', 'PARTIALLY_ORDERED', 'ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
  CREATE TYPE "SupplierInvoiceReconciliationStatus" AS ENUM ('PENDING', 'MATCHED', 'MISMATCH');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
  CREATE TYPE "SupplierReturnStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'CANCELLED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
  CREATE TYPE "SupplierRectificationType" AS ENUM ('TOTAL', 'PARTIAL');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
  CREATE TYPE "DocumentType" AS ENUM ('PURCHASE_REQUEST', 'PURCHASE_ORDER', 'GOODS_RECEIPT', 'SUPPLIER_INVOICE', 'SUPPLIER_RETURN', 'SUPPLIER_RECTIFICATION_INVOICE');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AlterEnum
ALTER TYPE "WorkOrderStatus" ADD VALUE IF NOT EXISTS 'PENDING_REPAIR';

-- AlterEnum
ALTER TYPE "InventoryMovementReason" ADD VALUE IF NOT EXISTS 'SUPPLIER_RETURN_OUT';

-- AlterEnum
BEGIN;
CREATE TYPE "PurchaseOrderStatus_new" AS ENUM ('DRAFT', 'CONFIRMED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED');
ALTER TABLE "PurchaseOrder" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "PurchaseOrder" ALTER COLUMN "status" TYPE "PurchaseOrderStatus_new"
USING (
  CASE
    WHEN "status"::text = 'SENT' THEN 'CONFIRMED'
    ELSE "status"::text
  END::"PurchaseOrderStatus_new"
);
ALTER TYPE "PurchaseOrderStatus" RENAME TO "PurchaseOrderStatus_old";
ALTER TYPE "PurchaseOrderStatus_new" RENAME TO "PurchaseOrderStatus";
DROP TYPE "PurchaseOrderStatus_old";
ALTER TABLE "PurchaseOrder" ALTER COLUMN "status" SET DEFAULT 'DRAFT';
COMMIT;

-- DropForeignKey
ALTER TABLE "PurchaseOrder" DROP CONSTRAINT "PurchaseOrder_supplierId_fkey";

-- DropForeignKey
ALTER TABLE "PurchaseOrderLine" DROP CONSTRAINT "PurchaseOrderLine_materialId_fkey";

-- DropForeignKey
ALTER TABLE "GoodsReceipt" DROP CONSTRAINT "GoodsReceipt_supplierId_fkey";

-- DropForeignKey
ALTER TABLE "GoodsReceiptLine" DROP CONSTRAINT "GoodsReceiptLine_materialId_fkey";

-- DropIndex
DROP INDEX "PurchaseOrder_tenantId_poNumber_key";

-- DropIndex
DROP INDEX "GoodsReceipt_tenantId_receiptNumber_key";

-- DropIndex
DROP INDEX "SupplierInvoice_tenantId_invoiceNumber_key";

-- AlterTable
ALTER TABLE "Material" ADD COLUMN     "pendingNormalization" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "PurchaseOrder" ADD COLUMN     "attachmentMeta" JSONB,
ADD COLUMN     "confirmedAt" TIMESTAMP(3),
ADD COLUMN     "internalNumber" TEXT,
ADD COLUMN     "supplierOrderNumber" TEXT,
ADD COLUMN     "vehicleId" TEXT,
ADD COLUMN     "workOrderId" TEXT,
ALTER COLUMN "supplierId" DROP NOT NULL,
ALTER COLUMN "poNumber" DROP NOT NULL;

-- AlterTable
ALTER TABLE "PurchaseOrderLine" ADD COLUMN     "estimatedReferenceSnapshot" TEXT,
ADD COLUMN     "oemReferenceSnapshot" TEXT,
ADD COLUMN     "purchaseRequestLineId" TEXT,
ADD COLUMN     "receivedQuantity" DECIMAL(14,3) NOT NULL DEFAULT 0,
ADD COLUMN     "supplierDiscountPercent" DECIMAL(5,2),
ADD COLUMN     "supplierTaxPercent" DECIMAL(5,2),
ADD COLUMN     "vehicleId" TEXT,
ADD COLUMN     "workOrderId" TEXT,
ALTER COLUMN "materialId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "GoodsReceipt" ADD COLUMN     "attachmentMeta" JSONB,
ADD COLUMN     "internalNumber" TEXT,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "supplierDeliveryNoteNumber" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3),
ADD COLUMN     "vehicleId" TEXT,
ADD COLUMN     "workOrderId" TEXT,
ALTER COLUMN "supplierId" DROP NOT NULL,
ALTER COLUMN "receiptNumber" DROP NOT NULL;

-- AlterTable
ALTER TABLE "GoodsReceiptLine" ADD COLUMN     "inventoryMovementId" TEXT,
ADD COLUMN     "isUnexpected" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "oemReferenceSnapshot" TEXT,
ADD COLUMN     "purchaseOrderLineId" TEXT,
ADD COLUMN     "purchaseRequestLineId" TEXT,
ADD COLUMN     "vehicleId" TEXT,
ADD COLUMN     "workOrderId" TEXT,
ALTER COLUMN "materialId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "SupplierInvoice" ADD COLUMN     "attachmentMeta" JSONB,
ADD COLUMN     "internalNumber" TEXT,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "receivedWithoutDeliveryNote" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "reconciliationDiff" JSONB,
ADD COLUMN     "reconciliationStatus" "SupplierInvoiceReconciliationStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "totalGross" DECIMAL(14,2),
ADD COLUMN     "totalNet" DECIMAL(14,2),
ADD COLUMN     "totalTax" DECIMAL(14,2),
ADD COLUMN     "updatedAt" TIMESTAMP(3),
ADD COLUMN     "vehicleId" TEXT,
ADD COLUMN     "workOrderId" TEXT,
ALTER COLUMN "invoiceNumber" DROP NOT NULL;

-- Backfill required columns for legacy rows
UPDATE "PurchaseOrder"
SET "internalNumber" = COALESCE(NULLIF("poNumber", ''), CONCAT('PO-LEGACY-', SUBSTRING("id" FROM 1 FOR 8)))
WHERE "internalNumber" IS NULL;

UPDATE "GoodsReceipt"
SET
  "internalNumber" = COALESCE(NULLIF("receiptNumber", ''), CONCAT('GR-LEGACY-', SUBSTRING("id" FROM 1 FOR 8))),
  "updatedAt" = COALESCE("updatedAt", "createdAt")
WHERE "internalNumber" IS NULL OR "updatedAt" IS NULL;

UPDATE "SupplierInvoice"
SET
  "internalNumber" = COALESCE(NULLIF("invoiceNumber", ''), CONCAT('SI-LEGACY-', SUBSTRING("id" FROM 1 FOR 8))),
  "updatedAt" = COALESCE("updatedAt", "createdAt")
WHERE "internalNumber" IS NULL OR "updatedAt" IS NULL;

ALTER TABLE "PurchaseOrder"
ALTER COLUMN "internalNumber" SET NOT NULL;

ALTER TABLE "GoodsReceipt"
ALTER COLUMN "internalNumber" SET NOT NULL,
ALTER COLUMN "updatedAt" SET NOT NULL;

ALTER TABLE "SupplierInvoice"
ALTER COLUMN "internalNumber" SET NOT NULL,
ALTER COLUMN "updatedAt" SET NOT NULL;

-- CreateTable
CREATE TABLE "PurchaseRequest" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "internalNumber" TEXT NOT NULL,
    "status" "PurchaseRequestStatus" NOT NULL DEFAULT 'DRAFT',
    "workOrderId" TEXT,
    "vehicleId" TEXT,
    "notes" TEXT,
    "requestedAt" TIMESTAMP(3),
    "attachmentMeta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PurchaseRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseRequestLine" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "purchaseRequestId" TEXT NOT NULL,
    "workOrderId" TEXT,
    "vehicleId" TEXT,
    "materialId" TEXT,
    "description" TEXT NOT NULL,
    "estimatedReference" TEXT,
    "quantity" DECIMAL(14,3) NOT NULL,
    "orderedQuantity" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "receivedQuantity" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "status" "PurchaseRequestStatus" NOT NULL DEFAULT 'DRAFT',
    "attachmentMeta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PurchaseRequestLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseRequestLineOrderLink" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "purchaseRequestLineId" TEXT NOT NULL,
    "purchaseOrderLineId" TEXT NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PurchaseRequestLineOrderLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplierInvoiceLine" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "supplierInvoiceId" TEXT NOT NULL,
    "goodsReceiptLineId" TEXT,
    "purchaseOrderLineId" TEXT,
    "purchaseRequestLineId" TEXT,
    "workOrderId" TEXT,
    "vehicleId" TEXT,
    "materialId" TEXT,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unitCost" DECIMAL(12,2) NOT NULL,
    "supplierDiscountPercent" DECIMAL(5,2),
    "supplierTaxPercent" DECIMAL(5,2),
    "unitCostNet" DECIMAL(12,2) NOT NULL,
    "totalNet" DECIMAL(14,2) NOT NULL,
    "supplierReferenceSnapshot" TEXT,
    "oemReferenceSnapshot" TEXT,
    "nameSnapshot" TEXT NOT NULL,
    "inventoryMovementId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupplierInvoiceLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplierReturn" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "workOrderId" TEXT,
    "vehicleId" TEXT,
    "internalNumber" TEXT NOT NULL,
    "supplierReturnNumber" TEXT,
    "status" "SupplierReturnStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "confirmedAt" TIMESTAMP(3),

    CONSTRAINT "SupplierReturn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplierReturnLine" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "supplierReturnId" TEXT NOT NULL,
    "goodsReceiptLineId" TEXT,
    "supplierInvoiceLineId" TEXT,
    "workOrderId" TEXT,
    "vehicleId" TEXT,
    "materialId" TEXT,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unitCost" DECIMAL(12,2),
    "supplierReferenceSnapshot" TEXT,
    "nameSnapshot" TEXT NOT NULL,
    "inventoryMovementId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupplierReturnLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplierRectificationInvoice" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "supplierInvoiceId" TEXT NOT NULL,
    "supplierReturnId" TEXT,
    "internalNumber" TEXT NOT NULL,
    "supplierRectificationNumber" TEXT,
    "type" "SupplierRectificationType" NOT NULL DEFAULT 'PARTIAL',
    "invoiceDate" TIMESTAMP(3) NOT NULL,
    "totalNet" DECIMAL(14,2),
    "totalTax" DECIMAL(14,2),
    "totalGross" DECIMAL(14,2),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupplierRectificationInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplierRectificationInvoiceLine" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "supplierRectificationInvoiceId" TEXT NOT NULL,
    "supplierInvoiceLineId" TEXT,
    "supplierReturnLineId" TEXT,
    "materialId" TEXT,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unitCost" DECIMAL(12,2),
    "supplierDiscountPercent" DECIMAL(5,2),
    "supplierTaxPercent" DECIMAL(5,2),
    "totalNet" DECIMAL(14,2),
    "nameSnapshot" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupplierRectificationInvoiceLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentSequence" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "documentType" "DocumentType" NOT NULL,
    "year" INTEGER NOT NULL,
    "nextNumber" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DocumentSequence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PurchaseRequest_tenantId_status_createdAt_idx" ON "PurchaseRequest"("tenantId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "PurchaseRequest_tenantId_workOrderId_idx" ON "PurchaseRequest"("tenantId", "workOrderId");

-- CreateIndex
CREATE INDEX "PurchaseRequest_tenantId_vehicleId_idx" ON "PurchaseRequest"("tenantId", "vehicleId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseRequest_tenantId_internalNumber_key" ON "PurchaseRequest"("tenantId", "internalNumber");

-- CreateIndex
CREATE INDEX "PurchaseRequestLine_tenantId_purchaseRequestId_idx" ON "PurchaseRequestLine"("tenantId", "purchaseRequestId");

-- CreateIndex
CREATE INDEX "PurchaseRequestLine_tenantId_workOrderId_idx" ON "PurchaseRequestLine"("tenantId", "workOrderId");

-- CreateIndex
CREATE INDEX "PurchaseRequestLine_tenantId_vehicleId_idx" ON "PurchaseRequestLine"("tenantId", "vehicleId");

-- CreateIndex
CREATE INDEX "PurchaseRequestLine_tenantId_materialId_idx" ON "PurchaseRequestLine"("tenantId", "materialId");

-- CreateIndex
CREATE INDEX "PurchaseRequestLineOrderLink_tenantId_purchaseRequestLineId_idx" ON "PurchaseRequestLineOrderLink"("tenantId", "purchaseRequestLineId");

-- CreateIndex
CREATE INDEX "PurchaseRequestLineOrderLink_tenantId_purchaseOrderLineId_idx" ON "PurchaseRequestLineOrderLink"("tenantId", "purchaseOrderLineId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseRequestLineOrderLink_tenantId_purchaseRequestLineId_key" ON "PurchaseRequestLineOrderLink"("tenantId", "purchaseRequestLineId", "purchaseOrderLineId");

-- CreateIndex
CREATE INDEX "SupplierInvoiceLine_tenantId_supplierInvoiceId_idx" ON "SupplierInvoiceLine"("tenantId", "supplierInvoiceId");

-- CreateIndex
CREATE INDEX "SupplierInvoiceLine_tenantId_goodsReceiptLineId_idx" ON "SupplierInvoiceLine"("tenantId", "goodsReceiptLineId");

-- CreateIndex
CREATE INDEX "SupplierInvoiceLine_tenantId_purchaseOrderLineId_idx" ON "SupplierInvoiceLine"("tenantId", "purchaseOrderLineId");

-- CreateIndex
CREATE INDEX "SupplierInvoiceLine_tenantId_purchaseRequestLineId_idx" ON "SupplierInvoiceLine"("tenantId", "purchaseRequestLineId");

-- CreateIndex
CREATE INDEX "SupplierInvoiceLine_tenantId_materialId_idx" ON "SupplierInvoiceLine"("tenantId", "materialId");

-- CreateIndex
CREATE INDEX "SupplierInvoiceLine_tenantId_workOrderId_idx" ON "SupplierInvoiceLine"("tenantId", "workOrderId");

-- CreateIndex
CREATE INDEX "SupplierInvoiceLine_tenantId_vehicleId_idx" ON "SupplierInvoiceLine"("tenantId", "vehicleId");

-- CreateIndex
CREATE INDEX "SupplierReturn_tenantId_supplierId_createdAt_idx" ON "SupplierReturn"("tenantId", "supplierId", "createdAt");

-- CreateIndex
CREATE INDEX "SupplierReturn_tenantId_status_idx" ON "SupplierReturn"("tenantId", "status");

-- CreateIndex
CREATE INDEX "SupplierReturn_tenantId_workOrderId_idx" ON "SupplierReturn"("tenantId", "workOrderId");

-- CreateIndex
CREATE INDEX "SupplierReturn_tenantId_vehicleId_idx" ON "SupplierReturn"("tenantId", "vehicleId");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierReturn_tenantId_internalNumber_key" ON "SupplierReturn"("tenantId", "internalNumber");

-- CreateIndex
CREATE INDEX "SupplierReturnLine_tenantId_supplierReturnId_idx" ON "SupplierReturnLine"("tenantId", "supplierReturnId");

-- CreateIndex
CREATE INDEX "SupplierReturnLine_tenantId_goodsReceiptLineId_idx" ON "SupplierReturnLine"("tenantId", "goodsReceiptLineId");

-- CreateIndex
CREATE INDEX "SupplierReturnLine_tenantId_supplierInvoiceLineId_idx" ON "SupplierReturnLine"("tenantId", "supplierInvoiceLineId");

-- CreateIndex
CREATE INDEX "SupplierReturnLine_tenantId_materialId_idx" ON "SupplierReturnLine"("tenantId", "materialId");

-- CreateIndex
CREATE INDEX "SupplierReturnLine_tenantId_workOrderId_idx" ON "SupplierReturnLine"("tenantId", "workOrderId");

-- CreateIndex
CREATE INDEX "SupplierReturnLine_tenantId_vehicleId_idx" ON "SupplierReturnLine"("tenantId", "vehicleId");

-- CreateIndex
CREATE INDEX "SupplierRectificationInvoice_tenantId_supplierId_invoiceDat_idx" ON "SupplierRectificationInvoice"("tenantId", "supplierId", "invoiceDate");

-- CreateIndex
CREATE INDEX "SupplierRectificationInvoice_tenantId_supplierInvoiceId_idx" ON "SupplierRectificationInvoice"("tenantId", "supplierInvoiceId");

-- CreateIndex
CREATE INDEX "SupplierRectificationInvoice_tenantId_supplierReturnId_idx" ON "SupplierRectificationInvoice"("tenantId", "supplierReturnId");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierRectificationInvoice_tenantId_internalNumber_key" ON "SupplierRectificationInvoice"("tenantId", "internalNumber");

-- CreateIndex
CREATE INDEX "SupplierRectificationInvoiceLine_tenantId_supplierRectifica_idx" ON "SupplierRectificationInvoiceLine"("tenantId", "supplierRectificationInvoiceId");

-- CreateIndex
CREATE INDEX "SupplierRectificationInvoiceLine_tenantId_supplierInvoiceLi_idx" ON "SupplierRectificationInvoiceLine"("tenantId", "supplierInvoiceLineId");

-- CreateIndex
CREATE INDEX "SupplierRectificationInvoiceLine_tenantId_supplierReturnLin_idx" ON "SupplierRectificationInvoiceLine"("tenantId", "supplierReturnLineId");

-- CreateIndex
CREATE INDEX "SupplierRectificationInvoiceLine_tenantId_materialId_idx" ON "SupplierRectificationInvoiceLine"("tenantId", "materialId");

-- CreateIndex
CREATE INDEX "DocumentSequence_tenantId_documentType_idx" ON "DocumentSequence"("tenantId", "documentType");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentSequence_tenantId_documentType_year_key" ON "DocumentSequence"("tenantId", "documentType", "year");

-- CreateIndex
CREATE INDEX "PurchaseOrder_tenantId_status_orderedAt_idx" ON "PurchaseOrder"("tenantId", "status", "orderedAt");

-- CreateIndex
CREATE INDEX "PurchaseOrder_tenantId_workOrderId_idx" ON "PurchaseOrder"("tenantId", "workOrderId");

-- CreateIndex
CREATE INDEX "PurchaseOrder_tenantId_vehicleId_idx" ON "PurchaseOrder"("tenantId", "vehicleId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrder_tenantId_internalNumber_key" ON "PurchaseOrder"("tenantId", "internalNumber");

-- CreateIndex
CREATE INDEX "PurchaseOrderLine_tenantId_workOrderId_idx" ON "PurchaseOrderLine"("tenantId", "workOrderId");

-- CreateIndex
CREATE INDEX "PurchaseOrderLine_tenantId_vehicleId_idx" ON "PurchaseOrderLine"("tenantId", "vehicleId");

-- CreateIndex
CREATE INDEX "PurchaseOrderLine_tenantId_purchaseRequestLineId_idx" ON "PurchaseOrderLine"("tenantId", "purchaseRequestLineId");

-- CreateIndex
CREATE INDEX "GoodsReceipt_tenantId_purchaseOrderId_idx" ON "GoodsReceipt"("tenantId", "purchaseOrderId");

-- CreateIndex
CREATE INDEX "GoodsReceipt_tenantId_workOrderId_idx" ON "GoodsReceipt"("tenantId", "workOrderId");

-- CreateIndex
CREATE INDEX "GoodsReceipt_tenantId_vehicleId_idx" ON "GoodsReceipt"("tenantId", "vehicleId");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReceipt_tenantId_internalNumber_key" ON "GoodsReceipt"("tenantId", "internalNumber");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_tenantId_purchaseOrderLineId_idx" ON "GoodsReceiptLine"("tenantId", "purchaseOrderLineId");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_tenantId_purchaseRequestLineId_idx" ON "GoodsReceiptLine"("tenantId", "purchaseRequestLineId");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_tenantId_workOrderId_idx" ON "GoodsReceiptLine"("tenantId", "workOrderId");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_tenantId_vehicleId_idx" ON "GoodsReceiptLine"("tenantId", "vehicleId");

-- CreateIndex
CREATE INDEX "SupplierInvoice_tenantId_reconciliationStatus_idx" ON "SupplierInvoice"("tenantId", "reconciliationStatus");

-- CreateIndex
CREATE INDEX "SupplierInvoice_tenantId_workOrderId_idx" ON "SupplierInvoice"("tenantId", "workOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierInvoice_tenantId_internalNumber_key" ON "SupplierInvoice"("tenantId", "internalNumber");

-- AddForeignKey
ALTER TABLE "PurchaseRequest" ADD CONSTRAINT "PurchaseRequest_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseRequest" ADD CONSTRAINT "PurchaseRequest_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseRequest" ADD CONSTRAINT "PurchaseRequest_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseRequestLine" ADD CONSTRAINT "PurchaseRequestLine_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseRequestLine" ADD CONSTRAINT "PurchaseRequestLine_purchaseRequestId_fkey" FOREIGN KEY ("purchaseRequestId") REFERENCES "PurchaseRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseRequestLine" ADD CONSTRAINT "PurchaseRequestLine_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseRequestLine" ADD CONSTRAINT "PurchaseRequestLine_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseRequestLine" ADD CONSTRAINT "PurchaseRequestLine_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT "PurchaseOrderLine_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT "PurchaseOrderLine_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT "PurchaseOrderLine_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT "PurchaseOrderLine_purchaseRequestLineId_fkey" FOREIGN KEY ("purchaseRequestLineId") REFERENCES "PurchaseRequestLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseRequestLineOrderLink" ADD CONSTRAINT "PurchaseRequestLineOrderLink_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseRequestLineOrderLink" ADD CONSTRAINT "PurchaseRequestLineOrderLink_purchaseRequestLineId_fkey" FOREIGN KEY ("purchaseRequestLineId") REFERENCES "PurchaseRequestLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseRequestLineOrderLink" ADD CONSTRAINT "PurchaseRequestLineOrderLink_purchaseOrderLineId_fkey" FOREIGN KEY ("purchaseOrderLineId") REFERENCES "PurchaseOrderLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceiptLine" ADD CONSTRAINT "GoodsReceiptLine_purchaseOrderLineId_fkey" FOREIGN KEY ("purchaseOrderLineId") REFERENCES "PurchaseOrderLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceiptLine" ADD CONSTRAINT "GoodsReceiptLine_purchaseRequestLineId_fkey" FOREIGN KEY ("purchaseRequestLineId") REFERENCES "PurchaseRequestLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceiptLine" ADD CONSTRAINT "GoodsReceiptLine_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceiptLine" ADD CONSTRAINT "GoodsReceiptLine_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceiptLine" ADD CONSTRAINT "GoodsReceiptLine_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceiptLine" ADD CONSTRAINT "GoodsReceiptLine_inventoryMovementId_fkey" FOREIGN KEY ("inventoryMovementId") REFERENCES "InventoryMovement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoice" ADD CONSTRAINT "SupplierInvoice_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoice" ADD CONSTRAINT "SupplierInvoice_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoiceLine" ADD CONSTRAINT "SupplierInvoiceLine_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoiceLine" ADD CONSTRAINT "SupplierInvoiceLine_supplierInvoiceId_fkey" FOREIGN KEY ("supplierInvoiceId") REFERENCES "SupplierInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoiceLine" ADD CONSTRAINT "SupplierInvoiceLine_goodsReceiptLineId_fkey" FOREIGN KEY ("goodsReceiptLineId") REFERENCES "GoodsReceiptLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoiceLine" ADD CONSTRAINT "SupplierInvoiceLine_purchaseOrderLineId_fkey" FOREIGN KEY ("purchaseOrderLineId") REFERENCES "PurchaseOrderLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoiceLine" ADD CONSTRAINT "SupplierInvoiceLine_purchaseRequestLineId_fkey" FOREIGN KEY ("purchaseRequestLineId") REFERENCES "PurchaseRequestLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoiceLine" ADD CONSTRAINT "SupplierInvoiceLine_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoiceLine" ADD CONSTRAINT "SupplierInvoiceLine_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoiceLine" ADD CONSTRAINT "SupplierInvoiceLine_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierInvoiceLine" ADD CONSTRAINT "SupplierInvoiceLine_inventoryMovementId_fkey" FOREIGN KEY ("inventoryMovementId") REFERENCES "InventoryMovement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierReturn" ADD CONSTRAINT "SupplierReturn_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierReturn" ADD CONSTRAINT "SupplierReturn_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierReturn" ADD CONSTRAINT "SupplierReturn_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierReturn" ADD CONSTRAINT "SupplierReturn_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierReturnLine" ADD CONSTRAINT "SupplierReturnLine_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierReturnLine" ADD CONSTRAINT "SupplierReturnLine_supplierReturnId_fkey" FOREIGN KEY ("supplierReturnId") REFERENCES "SupplierReturn"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierReturnLine" ADD CONSTRAINT "SupplierReturnLine_goodsReceiptLineId_fkey" FOREIGN KEY ("goodsReceiptLineId") REFERENCES "GoodsReceiptLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierReturnLine" ADD CONSTRAINT "SupplierReturnLine_supplierInvoiceLineId_fkey" FOREIGN KEY ("supplierInvoiceLineId") REFERENCES "SupplierInvoiceLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierReturnLine" ADD CONSTRAINT "SupplierReturnLine_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierReturnLine" ADD CONSTRAINT "SupplierReturnLine_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierReturnLine" ADD CONSTRAINT "SupplierReturnLine_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierReturnLine" ADD CONSTRAINT "SupplierReturnLine_inventoryMovementId_fkey" FOREIGN KEY ("inventoryMovementId") REFERENCES "InventoryMovement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierRectificationInvoice" ADD CONSTRAINT "SupplierRectificationInvoice_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierRectificationInvoice" ADD CONSTRAINT "SupplierRectificationInvoice_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierRectificationInvoice" ADD CONSTRAINT "SupplierRectificationInvoice_supplierInvoiceId_fkey" FOREIGN KEY ("supplierInvoiceId") REFERENCES "SupplierInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierRectificationInvoice" ADD CONSTRAINT "SupplierRectificationInvoice_supplierReturnId_fkey" FOREIGN KEY ("supplierReturnId") REFERENCES "SupplierReturn"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierRectificationInvoiceLine" ADD CONSTRAINT "SupplierRectificationInvoiceLine_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierRectificationInvoiceLine" ADD CONSTRAINT "SupplierRectificationInvoiceLine_supplierRectificationInvo_fkey" FOREIGN KEY ("supplierRectificationInvoiceId") REFERENCES "SupplierRectificationInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierRectificationInvoiceLine" ADD CONSTRAINT "SupplierRectificationInvoiceLine_supplierInvoiceLineId_fkey" FOREIGN KEY ("supplierInvoiceLineId") REFERENCES "SupplierInvoiceLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierRectificationInvoiceLine" ADD CONSTRAINT "SupplierRectificationInvoiceLine_supplierReturnLineId_fkey" FOREIGN KEY ("supplierReturnLineId") REFERENCES "SupplierReturnLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierRectificationInvoiceLine" ADD CONSTRAINT "SupplierRectificationInvoiceLine_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentSequence" ADD CONSTRAINT "DocumentSequence_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
