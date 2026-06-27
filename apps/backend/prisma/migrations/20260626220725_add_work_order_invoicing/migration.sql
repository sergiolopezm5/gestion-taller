-- AlterEnum
ALTER TYPE "DocumentType" ADD VALUE 'INVOICE';

-- AlterTable
ALTER TABLE "WorkOrder" ADD COLUMN     "invoiceNumber" TEXT,
ADD COLUMN     "invoicedAt" TIMESTAMP(3),
ADD COLUMN     "invoicedByUserId" TEXT;

-- CreateIndex
CREATE INDEX "WorkOrder_tenantId_invoicedAt_idx" ON "WorkOrder"("tenantId", "invoicedAt");
