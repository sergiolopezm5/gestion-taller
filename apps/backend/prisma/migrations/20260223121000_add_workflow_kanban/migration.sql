-- CreateEnum
CREATE TYPE "WorkOrderPriority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "WorkOrderCardMode" AS ENUM ('STANDARD', 'CONDENSED');

-- CreateTable
CREATE TABLE "WorkOrderColumn" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "mappedStatus" "WorkOrderStatus",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkOrderColumn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserWorkOrderCardPrefs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "mode" "WorkOrderCardMode" NOT NULL DEFAULT 'STANDARD',
    "visibleFields" JSONB NOT NULL,
    "fieldOrder" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserWorkOrderCardPrefs_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "WorkOrder"
  ADD COLUMN "priority" "WorkOrderPriority" NOT NULL DEFAULT 'NORMAL',
  ADD COLUMN "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "workOrderColumnId" TEXT;

-- Seed default workflow columns for every tenant (5 columns mapped 1:1 with WorkOrderStatus)
INSERT INTO "WorkOrderColumn" ("id", "tenantId", "name", "position", "isArchived", "mappedStatus", "createdAt", "updatedAt")
SELECT
  concat('woc_', md5(t."id" || ':' || seed."mappedStatus"::text)),
  t."id",
  seed."name",
  seed."position",
  false,
  seed."mappedStatus",
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Tenant" t
CROSS JOIN (
  VALUES
    ('Recibido'::TEXT, 0, 'RECEIVED'::"WorkOrderStatus"),
    ('En progreso'::TEXT, 1, 'IN_PROGRESS'::"WorkOrderStatus"),
    ('Esperando repuestos'::TEXT, 2, 'WAITING_PARTS'::"WorkOrderStatus"),
    ('Finalizado'::TEXT, 3, 'DONE'::"WorkOrderStatus"),
    ('Cancelado'::TEXT, 4, 'CANCELLED'::"WorkOrderStatus")
) AS seed("name", "position", "mappedStatus")
WHERE NOT EXISTS (
  SELECT 1 FROM "WorkOrderColumn" c WHERE c."tenantId" = t."id"
);

-- Backfill existing work orders to matching tenant column by current status
UPDATE "WorkOrder" w
SET "workOrderColumnId" = c."id"
FROM "WorkOrderColumn" c
WHERE w."tenantId" = c."tenantId"
  AND w."status" = c."mappedStatus"
  AND w."workOrderColumnId" IS NULL;

-- CreateIndex
CREATE INDEX "WorkOrderColumn_tenantId_idx" ON "WorkOrderColumn"("tenantId");

-- CreateIndex
CREATE INDEX "WorkOrderColumn_tenantId_position_idx" ON "WorkOrderColumn"("tenantId", "position");

-- CreateIndex
CREATE INDEX "WorkOrderColumn_tenantId_isArchived_idx" ON "WorkOrderColumn"("tenantId", "isArchived");

-- CreateIndex
CREATE INDEX "WorkOrderColumn_tenantId_mappedStatus_idx" ON "WorkOrderColumn"("tenantId", "mappedStatus");

-- CreateIndex
CREATE UNIQUE INDEX "UserWorkOrderCardPrefs_tenantId_userId_key" ON "UserWorkOrderCardPrefs"("tenantId", "userId");

-- CreateIndex
CREATE INDEX "UserWorkOrderCardPrefs_tenantId_idx" ON "UserWorkOrderCardPrefs"("tenantId");

-- CreateIndex
CREATE INDEX "UserWorkOrderCardPrefs_userId_idx" ON "UserWorkOrderCardPrefs"("userId");

-- CreateIndex
CREATE INDEX "WorkOrder_tenantId_workOrderColumnId_idx" ON "WorkOrder"("tenantId", "workOrderColumnId");

-- AddForeignKey
ALTER TABLE "WorkOrderColumn" ADD CONSTRAINT "WorkOrderColumn_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrder" ADD CONSTRAINT "WorkOrder_workOrderColumnId_fkey" FOREIGN KEY ("workOrderColumnId") REFERENCES "WorkOrderColumn"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserWorkOrderCardPrefs" ADD CONSTRAINT "UserWorkOrderCardPrefs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserWorkOrderCardPrefs" ADD CONSTRAINT "UserWorkOrderCardPrefs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
