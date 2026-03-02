-- CreateEnum
CREATE TYPE "InspectionRating" AS ENUM ('OK', 'NEED_ATTENTION', 'URGENT', 'NOT_INSPECTED', 'NA');

-- CreateEnum
CREATE TYPE "WorkOrderInspectionStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED');

-- CreateTable
CREATE TABLE "InspectionTemplate" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InspectionTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InspectionTemplateSection" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InspectionTemplateSection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InspectionTemplateItem" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InspectionTemplateItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkOrderInspection" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "templateId" TEXT,
    "nameSnapshot" TEXT NOT NULL,
    "descriptionSnapshot" TEXT,
    "status" "WorkOrderInspectionStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "completedAt" TIMESTAMP(3),
    "completedById" TEXT,
    "note" TEXT,
    "internalNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkOrderInspection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkOrderInspectionSection" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "inspectionId" TEXT NOT NULL,
    "titleSnapshot" TEXT NOT NULL,
    "descriptionSnapshot" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkOrderInspectionSection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkOrderInspectionItem" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "inspectionSectionId" TEXT NOT NULL,
    "titleSnapshot" TEXT NOT NULL,
    "descriptionSnapshot" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "rating" "InspectionRating",
    "note" TEXT,
    "internalNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkOrderInspectionItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InspectionTemplate_tenantId_idx" ON "InspectionTemplate"("tenantId");
CREATE INDEX "InspectionTemplate_tenantId_isArchived_idx" ON "InspectionTemplate"("tenantId", "isArchived");
CREATE INDEX "InspectionTemplate_tenantId_createdAt_idx" ON "InspectionTemplate"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "InspectionTemplateSection_tenantId_idx" ON "InspectionTemplateSection"("tenantId");
CREATE INDEX "InspectionTemplateSection_tenantId_templateId_idx" ON "InspectionTemplateSection"("tenantId", "templateId");
CREATE INDEX "InspectionTemplateSection_tenantId_templateId_position_idx" ON "InspectionTemplateSection"("tenantId", "templateId", "position");

-- CreateIndex
CREATE INDEX "InspectionTemplateItem_tenantId_idx" ON "InspectionTemplateItem"("tenantId");
CREATE INDEX "InspectionTemplateItem_tenantId_sectionId_idx" ON "InspectionTemplateItem"("tenantId", "sectionId");
CREATE INDEX "InspectionTemplateItem_tenantId_sectionId_position_idx" ON "InspectionTemplateItem"("tenantId", "sectionId", "position");

-- CreateIndex
CREATE INDEX "WorkOrderInspection_tenantId_idx" ON "WorkOrderInspection"("tenantId");
CREATE INDEX "WorkOrderInspection_tenantId_workOrderId_idx" ON "WorkOrderInspection"("tenantId", "workOrderId");
CREATE INDEX "WorkOrderInspection_tenantId_status_idx" ON "WorkOrderInspection"("tenantId", "status");
CREATE UNIQUE INDEX "WorkOrderInspection_tenantId_workOrderId_templateId_key" ON "WorkOrderInspection"("tenantId", "workOrderId", "templateId");

-- CreateIndex
CREATE INDEX "WorkOrderInspectionSection_tenantId_idx" ON "WorkOrderInspectionSection"("tenantId");
CREATE INDEX "WorkOrderInspectionSection_tenantId_inspectionId_idx" ON "WorkOrderInspectionSection"("tenantId", "inspectionId");
CREATE INDEX "WorkOrderInspectionSection_tenantId_inspectionId_position_idx" ON "WorkOrderInspectionSection"("tenantId", "inspectionId", "position");

-- CreateIndex
CREATE INDEX "WorkOrderInspectionItem_tenantId_idx" ON "WorkOrderInspectionItem"("tenantId");
CREATE INDEX "WorkOrderInspectionItem_tenantId_inspectionSectionId_idx" ON "WorkOrderInspectionItem"("tenantId", "inspectionSectionId");
CREATE INDEX "WorkOrderInspectionItem_tenantId_inspectionSectionId_position_idx" ON "WorkOrderInspectionItem"("tenantId", "inspectionSectionId", "position");

-- AddForeignKey
ALTER TABLE "InspectionTemplate" ADD CONSTRAINT "InspectionTemplate_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionTemplateSection" ADD CONSTRAINT "InspectionTemplateSection_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InspectionTemplateSection" ADD CONSTRAINT "InspectionTemplateSection_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "InspectionTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionTemplateItem" ADD CONSTRAINT "InspectionTemplateItem_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InspectionTemplateItem" ADD CONSTRAINT "InspectionTemplateItem_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "InspectionTemplateSection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderInspection" ADD CONSTRAINT "WorkOrderInspection_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WorkOrderInspection" ADD CONSTRAINT "WorkOrderInspection_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkOrderInspection" ADD CONSTRAINT "WorkOrderInspection_completedById_fkey" FOREIGN KEY ("completedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderInspectionSection" ADD CONSTRAINT "WorkOrderInspectionSection_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WorkOrderInspectionSection" ADD CONSTRAINT "WorkOrderInspectionSection_inspectionId_fkey" FOREIGN KEY ("inspectionId") REFERENCES "WorkOrderInspection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderInspectionItem" ADD CONSTRAINT "WorkOrderInspectionItem_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WorkOrderInspectionItem" ADD CONSTRAINT "WorkOrderInspectionItem_inspectionSectionId_fkey" FOREIGN KEY ("inspectionSectionId") REFERENCES "WorkOrderInspectionSection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
