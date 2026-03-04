-- Enums
CREATE TYPE "InventoryItemType" AS ENUM ('STANDARD', 'TIRE');
CREATE TYPE "TireSeason" AS ENUM ('SUMMER', 'WINTER', 'ALL_SEASON');
CREATE TYPE "PurchaseOrderStatus" AS ENUM ('DRAFT', 'SENT', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED');

ALTER TYPE "InventoryMovementReason" ADD VALUE IF NOT EXISTS 'OPENING_BALANCE_IN';
ALTER TYPE "InventoryMovementReason" ADD VALUE IF NOT EXISTS 'PURCHASE_IN';

-- Material extensions
ALTER TABLE "Material"
  ALTER COLUMN "sku" DROP NOT NULL,
  ADD COLUMN "ean" TEXT,
  ADD COLUMN "manufacturerRef" TEXT,
  ADD COLUMN "nameNormalized" TEXT,
  ADD COLUMN "categoryId" TEXT,
  ADD COLUMN "subcategoryId" TEXT,
  ADD COLUMN "location" TEXT,
  ADD COLUMN "description" TEXT,
  ADD COLUMN "type" "InventoryItemType" NOT NULL DEFAULT 'STANDARD',
  ADD COLUMN "salePriceBase" DECIMAL(12,2),
  ADD COLUMN "marginOverridePercent" DECIMAL(5,2),
  ADD COLUMN "taxOverridePercent" DECIMAL(5,2),
  ADD COLUMN "discountOverridePercent" DECIMAL(5,2),
  ADD COLUMN "discountOverrideAmount" DECIMAL(12,2),
  ADD COLUMN "minStockOverride" DECIMAL(14,3),
  ADD COLUMN "tireWidth" INTEGER,
  ADD COLUMN "tireProfile" INTEGER,
  ADD COLUMN "tireRim" INTEGER,
  ADD COLUMN "tireLoadIndex" INTEGER,
  ADD COLUMN "tireSpeedIndex" TEXT,
  ADD COLUMN "tireSeason" "TireSeason";

DROP INDEX IF EXISTS "Material_tenantId_sku_key";
CREATE INDEX "Material_tenantId_categoryId_idx" ON "Material"("tenantId", "categoryId");
CREATE INDEX "Material_tenantId_subcategoryId_idx" ON "Material"("tenantId", "subcategoryId");
CREATE INDEX "Material_tenantId_nameNormalized_idx" ON "Material"("tenantId", "nameNormalized");
CREATE UNIQUE INDEX "Material_tenantId_sku_not_null_key" ON "Material"("tenantId", "sku") WHERE "sku" IS NOT NULL;
CREATE UNIQUE INDEX "Material_tenantId_ean_not_null_key" ON "Material"("tenantId", "ean") WHERE "ean" IS NOT NULL;

-- Inventory categories and settings
CREATE TABLE "InventoryCategory" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InventoryCategory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "InventorySubcategory" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "categoryId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InventorySubcategory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TenantInventorySettings" (
  "tenantId" TEXT NOT NULL,
  "defaultTaxPercent" DECIMAL(5,2) NOT NULL DEFAULT 21,
  "defaultMarginPercent" DECIMAL(5,2) NOT NULL DEFAULT 0,
  "defaultDiscountPercent" DECIMAL(5,2) NOT NULL DEFAULT 0,
  "defaultMinStock" DECIMAL(14,3) NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TenantInventorySettings_pkey" PRIMARY KEY ("tenantId")
);

CREATE TABLE "InventoryCategorySettings" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "categoryId" TEXT NOT NULL,
  "taxPercent" DECIMAL(5,2),
  "marginPercent" DECIMAL(5,2),
  "discountPercent" DECIMAL(5,2),
  "minStock" DECIMAL(14,3),
  CONSTRAINT "InventoryCategorySettings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "InventorySubcategorySettings" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "subcategoryId" TEXT NOT NULL,
  "taxPercent" DECIMAL(5,2),
  "marginPercent" DECIMAL(5,2),
  "discountPercent" DECIMAL(5,2),
  "minStock" DECIMAL(14,3),
  CONSTRAINT "InventorySubcategorySettings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "InventoryCategory_tenantId_name_key" ON "InventoryCategory"("tenantId", "name");
CREATE INDEX "InventoryCategory_tenantId_position_idx" ON "InventoryCategory"("tenantId", "position");
CREATE UNIQUE INDEX "InventorySubcategory_tenantId_categoryId_name_key" ON "InventorySubcategory"("tenantId", "categoryId", "name");
CREATE INDEX "InventorySubcategory_tenantId_categoryId_position_idx" ON "InventorySubcategory"("tenantId", "categoryId", "position");
CREATE UNIQUE INDEX "InventoryCategorySettings_tenantId_categoryId_key" ON "InventoryCategorySettings"("tenantId", "categoryId");
CREATE UNIQUE INDEX "InventorySubcategorySettings_tenantId_subcategoryId_key" ON "InventorySubcategorySettings"("tenantId", "subcategoryId");

ALTER TABLE "Material" ADD CONSTRAINT "Material_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "InventoryCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Material" ADD CONSTRAINT "Material_subcategoryId_fkey" FOREIGN KEY ("subcategoryId") REFERENCES "InventorySubcategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "InventoryCategory" ADD CONSTRAINT "InventoryCategory_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InventorySubcategory" ADD CONSTRAINT "InventorySubcategory_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InventorySubcategory" ADD CONSTRAINT "InventorySubcategory_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "InventoryCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TenantInventorySettings" ADD CONSTRAINT "TenantInventorySettings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InventoryCategorySettings" ADD CONSTRAINT "InventoryCategorySettings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InventoryCategorySettings" ADD CONSTRAINT "InventoryCategorySettings_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "InventoryCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InventorySubcategorySettings" ADD CONSTRAINT "InventorySubcategorySettings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InventorySubcategorySettings" ADD CONSTRAINT "InventorySubcategorySettings_subcategoryId_fkey" FOREIGN KEY ("subcategoryId") REFERENCES "InventorySubcategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Inventory item cache extensions
ALTER TABLE "InventoryItem"
  ADD COLUMN "lastCost" DECIMAL(12,2),
  ADD COLUMN "averageCost" DECIMAL(12,2);

-- Inventory movement ledger extensions
ALTER TABLE "InventoryMovement"
  ADD COLUMN "quantity" DECIMAL(14,3),
  ADD COLUMN "refType" TEXT,
  ADD COLUMN "refId" TEXT,
  ADD COLUMN "unitCostSnapshot" DECIMAL(12,2);

CREATE INDEX "InventoryMovement_tenantId_refType_refId_idx" ON "InventoryMovement"("tenantId", "refType", "refId");

-- Supplier-product map
CREATE TABLE "SupplierProduct" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "supplierId" TEXT NOT NULL,
  "materialId" TEXT NOT NULL,
  "supplierReference" TEXT,
  "lastCost" DECIMAL(12,2),
  "lastDiscountPercent" DECIMAL(5,2),
  "preferred" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SupplierProduct_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SupplierProduct_tenantId_supplierId_materialId_key" ON "SupplierProduct"("tenantId", "supplierId", "materialId");
CREATE INDEX "SupplierProduct_tenantId_materialId_preferred_idx" ON "SupplierProduct"("tenantId", "materialId", "preferred");
ALTER TABLE "SupplierProduct" ADD CONSTRAINT "SupplierProduct_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SupplierProduct" ADD CONSTRAINT "SupplierProduct_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SupplierProduct" ADD CONSTRAINT "SupplierProduct_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Purchase and receipts
CREATE TABLE "PurchaseOrder" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "supplierId" TEXT NOT NULL,
  "poNumber" TEXT NOT NULL,
  "status" "PurchaseOrderStatus" NOT NULL DEFAULT 'DRAFT',
  "notes" TEXT,
  "orderedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PurchaseOrder_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PurchaseOrderLine" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "purchaseOrderId" TEXT NOT NULL,
  "materialId" TEXT NOT NULL,
  "quantity" DECIMAL(14,3) NOT NULL,
  "unitCost" DECIMAL(12,2),
  "supplierReferenceSnapshot" TEXT,
  "nameSnapshot" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PurchaseOrderLine_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GoodsReceipt" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "supplierId" TEXT NOT NULL,
  "purchaseOrderId" TEXT,
  "receiptNumber" TEXT NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GoodsReceipt_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GoodsReceiptLine" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "goodsReceiptId" TEXT NOT NULL,
  "materialId" TEXT NOT NULL,
  "quantity" DECIMAL(14,3) NOT NULL,
  "unitCost" DECIMAL(12,2) NOT NULL,
  "supplierDiscountPercent" DECIMAL(5,2),
  "supplierTaxPercent" DECIMAL(5,2),
  "unitCostNet" DECIMAL(12,2) NOT NULL,
  "totalNet" DECIMAL(14,2) NOT NULL,
  "supplierReferenceSnapshot" TEXT,
  "nameSnapshot" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GoodsReceiptLine_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SupplierInvoice" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "supplierId" TEXT NOT NULL,
  "invoiceNumber" TEXT NOT NULL,
  "invoiceDate" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SupplierInvoice_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SupplierInvoiceReceipt" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "supplierInvoiceId" TEXT NOT NULL,
  "goodsReceiptId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SupplierInvoiceReceipt_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PurchaseOrder_tenantId_poNumber_key" ON "PurchaseOrder"("tenantId", "poNumber");
CREATE INDEX "PurchaseOrder_tenantId_supplierId_orderedAt_idx" ON "PurchaseOrder"("tenantId", "supplierId", "orderedAt");
CREATE INDEX "PurchaseOrderLine_tenantId_purchaseOrderId_idx" ON "PurchaseOrderLine"("tenantId", "purchaseOrderId");
CREATE INDEX "PurchaseOrderLine_tenantId_materialId_idx" ON "PurchaseOrderLine"("tenantId", "materialId");
CREATE UNIQUE INDEX "GoodsReceipt_tenantId_receiptNumber_key" ON "GoodsReceipt"("tenantId", "receiptNumber");
CREATE INDEX "GoodsReceipt_tenantId_supplierId_receivedAt_idx" ON "GoodsReceipt"("tenantId", "supplierId", "receivedAt");
CREATE INDEX "GoodsReceiptLine_tenantId_goodsReceiptId_idx" ON "GoodsReceiptLine"("tenantId", "goodsReceiptId");
CREATE INDEX "GoodsReceiptLine_tenantId_materialId_idx" ON "GoodsReceiptLine"("tenantId", "materialId");
CREATE UNIQUE INDEX "SupplierInvoice_tenantId_invoiceNumber_key" ON "SupplierInvoice"("tenantId", "invoiceNumber");
CREATE INDEX "SupplierInvoice_tenantId_supplierId_invoiceDate_idx" ON "SupplierInvoice"("tenantId", "supplierId", "invoiceDate");
CREATE UNIQUE INDEX "SupplierInvoiceReceipt_tenantId_supplierInvoiceId_goodsReceiptId_key" ON "SupplierInvoiceReceipt"("tenantId", "supplierInvoiceId", "goodsReceiptId");
CREATE INDEX "SupplierInvoiceReceipt_tenantId_goodsReceiptId_idx" ON "SupplierInvoiceReceipt"("tenantId", "goodsReceiptId");

ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT "PurchaseOrderLine_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT "PurchaseOrderLine_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "PurchaseOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT "PurchaseOrderLine_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "PurchaseOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "GoodsReceiptLine" ADD CONSTRAINT "GoodsReceiptLine_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "GoodsReceiptLine" ADD CONSTRAINT "GoodsReceiptLine_goodsReceiptId_fkey" FOREIGN KEY ("goodsReceiptId") REFERENCES "GoodsReceipt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GoodsReceiptLine" ADD CONSTRAINT "GoodsReceiptLine_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SupplierInvoice" ADD CONSTRAINT "SupplierInvoice_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SupplierInvoice" ADD CONSTRAINT "SupplierInvoice_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SupplierInvoiceReceipt" ADD CONSTRAINT "SupplierInvoiceReceipt_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SupplierInvoiceReceipt" ADD CONSTRAINT "SupplierInvoiceReceipt_supplierInvoiceId_fkey" FOREIGN KEY ("supplierInvoiceId") REFERENCES "SupplierInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SupplierInvoiceReceipt" ADD CONSTRAINT "SupplierInvoiceReceipt_goodsReceiptId_fkey" FOREIGN KEY ("goodsReceiptId") REFERENCES "GoodsReceipt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Work order part snapshots
ALTER TABLE "WorkOrderPart"
  ADD COLUMN "materialId" TEXT,
  ADD COLUMN "supplierIdSnapshot" TEXT,
  ADD COLUMN "costSnapshot" DECIMAL(12,2),
  ADD COLUMN "supplierDiscountSnapshotPercent" DECIMAL(5,2),
  ADD COLUMN "saleUnitPriceSnapshot" DECIMAL(12,2),
  ADD COLUMN "saleDiscountPercent" DECIMAL(5,2),
  ADD COLUMN "saleDiscountAmount" DECIMAL(12,2);

CREATE INDEX "WorkOrderPart_tenantId_materialId_idx" ON "WorkOrderPart"("tenantId", "materialId");
ALTER TABLE "WorkOrderPart" ADD CONSTRAINT "WorkOrderPart_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WorkOrderPart" ADD CONSTRAINT "WorkOrderPart_supplierIdSnapshot_fkey" FOREIGN KEY ("supplierIdSnapshot") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;
