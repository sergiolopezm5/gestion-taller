-- Alinea la base de datos con schema.prisma.
--
-- Varias migraciones antiguas escritas a mano dejaron diferencias con el schema
-- (las mismas al reproducir todas las migraciones desde cero, así que producción
-- también las tiene). Prisma no las detecta en `migrate deploy`, pero `migrate dev`
-- las arrastraría en la siguiente migración generada.
--
-- 1) FKs opcionales creadas con ON DELETE RESTRICT; el schema (relación opcional sin
--    onDelete explícito) espera SET NULL. El código ya impide borrar servicios/manos
--    de obra con piezas asociadas, así que no cambia el comportamiento de la app.
-- 2) DEFAULT sobrante en columnas "updatedAt" (Prisma las rellena siempre).
-- 3) Índices cuyo nombre truncó PostgreSQL a 63 caracteres de forma distinta a Prisma.

-- DropForeignKey
ALTER TABLE "ServiceTemplatePart" DROP CONSTRAINT "ServiceTemplatePart_inventoryItemId_fkey";

-- DropForeignKey
ALTER TABLE "WorkOrderPart" DROP CONSTRAINT "WorkOrderPart_inventoryItemId_fkey";

-- DropForeignKey
ALTER TABLE "WorkOrderPart" DROP CONSTRAINT "WorkOrderPart_inventoryMovementId_fkey";

-- DropForeignKey
ALTER TABLE "WorkOrderPart" DROP CONSTRAINT "WorkOrderPart_laborId_fkey";

-- DropForeignKey
ALTER TABLE "WorkOrderPart" DROP CONSTRAINT "WorkOrderPart_serviceId_fkey";

-- DropForeignKey
ALTER TABLE "WorkOrderServiceLabor" DROP CONSTRAINT "WorkOrderServiceLabor_serviceId_fkey";

-- AlterTable
ALTER TABLE "Customer" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "InventoryCategory" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "InventorySubcategory" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "PurchaseOrder" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "PurchaseOrderLine" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "SupplierProduct" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "TenantInventorySettings" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "Vehicle" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AddForeignKey
ALTER TABLE "WorkOrderServiceLabor" ADD CONSTRAINT "WorkOrderServiceLabor_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "WorkOrderService"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderPart" ADD CONSTRAINT "WorkOrderPart_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "WorkOrderService"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderPart" ADD CONSTRAINT "WorkOrderPart_laborId_fkey" FOREIGN KEY ("laborId") REFERENCES "WorkOrderServiceLabor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderPart" ADD CONSTRAINT "WorkOrderPart_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderPart" ADD CONSTRAINT "WorkOrderPart_inventoryMovementId_fkey" FOREIGN KEY ("inventoryMovementId") REFERENCES "InventoryMovement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceTemplatePart" ADD CONSTRAINT "ServiceTemplatePart_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "CalendarIntegrationCalendar_tenantId_integrationId_isEnabled_id" RENAME TO "CalendarIntegrationCalendar_tenantId_integrationId_isEnable_idx";

-- RenameIndex
ALTER INDEX "CalendarIntegrationCalendar_tenantId_integrationId_remoteHref_k" RENAME TO "CalendarIntegrationCalendar_tenantId_integrationId_remoteHr_key";

-- RenameIndex
ALTER INDEX "SupplierInvoiceReceipt_tenantId_supplierInvoiceId_goodsReceiptI" RENAME TO "SupplierInvoiceReceipt_tenantId_supplierInvoiceId_goodsRece_key";

-- RenameIndex
ALTER INDEX "WorkOrderInspectionItem_tenantId_inspectionSectionId_position_i" RENAME TO "WorkOrderInspectionItem_tenantId_inspectionSectionId_positi_idx";

-- RenameIndex
ALTER INDEX "WorkOrderServiceInspectionLink_tenantId_serviceId_inspectionId_" RENAME TO "WorkOrderServiceInspectionLink_tenantId_serviceId_inspectio_key";

-- RenameIndex
ALTER INDEX "WorkOrderServiceLabor_tenantId_plannedDate_mechanicId_plannedPo" RENAME TO "WorkOrderServiceLabor_tenantId_plannedDate_mechanicId_plann_idx";

-- RenameIndex
ALTER INDEX "WorkOrderStagingAssignment_tenantId_stagingSlotId_releasedAt_id" RENAME TO "WorkOrderStagingAssignment_tenantId_stagingSlotId_releasedA_idx";

