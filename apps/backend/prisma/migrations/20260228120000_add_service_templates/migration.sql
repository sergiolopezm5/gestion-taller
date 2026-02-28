-- AlterTable
ALTER TABLE "WorkOrderPart"
ADD COLUMN "isPlaceholder" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "placeholderLabel" TEXT,
ADD COLUMN "placeholderCategory" TEXT,
ADD COLUMN "placeholderRequired" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "unit" TEXT;

-- CreateTable
CREATE TABLE "ServiceTemplate" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServiceTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceTemplateLabor" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "estimatedMinutes" INTEGER,
    "billedMinutes" INTEGER,
    "rateSnapshot" DECIMAL(12,2),
    "discountAmount" DECIMAL(12,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServiceTemplateLabor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceTemplatePart" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "isPlaceholder" BOOLEAN NOT NULL DEFAULT false,
    "inventoryItemId" TEXT,
    "placeholderLabel" TEXT,
    "placeholderCategory" TEXT,
    "placeholderRequired" BOOLEAN NOT NULL DEFAULT true,
    "nameSnapshot" TEXT NOT NULL,
    "referenceSnapshot" TEXT,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unit" TEXT,
    "unitPriceSnapshot" DECIMAL(12,2),
    "discountAmount" DECIMAL(12,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServiceTemplatePart_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ServiceTemplate_tenantId_idx" ON "ServiceTemplate"("tenantId");
CREATE INDEX "ServiceTemplate_tenantId_isArchived_idx" ON "ServiceTemplate"("tenantId", "isArchived");
CREATE INDEX "ServiceTemplate_tenantId_createdAt_idx" ON "ServiceTemplate"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "ServiceTemplateLabor_tenantId_idx" ON "ServiceTemplateLabor"("tenantId");
CREATE INDEX "ServiceTemplateLabor_tenantId_templateId_idx" ON "ServiceTemplateLabor"("tenantId", "templateId");

-- CreateIndex
CREATE INDEX "ServiceTemplatePart_tenantId_idx" ON "ServiceTemplatePart"("tenantId");
CREATE INDEX "ServiceTemplatePart_tenantId_templateId_idx" ON "ServiceTemplatePart"("tenantId", "templateId");
CREATE INDEX "ServiceTemplatePart_tenantId_inventoryItemId_idx" ON "ServiceTemplatePart"("tenantId", "inventoryItemId");

-- AddForeignKey
ALTER TABLE "ServiceTemplate" ADD CONSTRAINT "ServiceTemplate_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceTemplateLabor" ADD CONSTRAINT "ServiceTemplateLabor_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ServiceTemplateLabor" ADD CONSTRAINT "ServiceTemplateLabor_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ServiceTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceTemplatePart" ADD CONSTRAINT "ServiceTemplatePart_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ServiceTemplatePart" ADD CONSTRAINT "ServiceTemplatePart_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ServiceTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ServiceTemplatePart" ADD CONSTRAINT "ServiceTemplatePart_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
