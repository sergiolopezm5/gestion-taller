-- Campos de ciclo de vida de la OT
ALTER TABLE "WorkOrder"
  ADD COLUMN "promisedAt" TIMESTAMP(3),
  ADD COLUMN "checkedInAt" TIMESTAMP(3),
  ADD COLUMN "checkedOutAt" TIMESTAMP(3),
  ADD COLUMN "statusChangedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "WorkOrder" SET "statusChangedAt" = "updatedAt";
-- Hasta ahora la OT se abría con el vehículo en el taller.
UPDATE "WorkOrder" SET "checkedInAt" = "createdAt" WHERE "status" <> 'CANCELLED';
UPDATE "WorkOrder" SET "checkedOutAt" = "invoicedAt" WHERE "invoicedAt" IS NOT NULL;

-- Historial de estados
CREATE TABLE "WorkOrderStatusHistory" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "fromStatus" "WorkOrderStatus",
    "toStatus" "WorkOrderStatus" NOT NULL,
    "source" "WorkOrderStatusChangeSource" NOT NULL DEFAULT 'MANUAL',
    "reason" TEXT,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WorkOrderStatusHistory_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "WorkOrderStatusHistory_tenantId_workOrderId_createdAt_idx" ON "WorkOrderStatusHistory"("tenantId", "workOrderId", "createdAt");
ALTER TABLE "WorkOrderStatusHistory" ADD CONSTRAINT "WorkOrderStatusHistory_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WorkOrderStatusHistory" ADD CONSTRAINT "WorkOrderStatusHistory_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkOrderStatusHistory" ADD CONSTRAINT "WorkOrderStatusHistory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Columnas del Kanban: una por estado.
-- 1) Las columnas libres (sin estado) o duplicadas se convierten en etiqueta de sus OTs.
WITH ranked AS (
  SELECT "id", "name", "mappedStatus",
         ROW_NUMBER() OVER (PARTITION BY "tenantId", "mappedStatus" ORDER BY "position", "createdAt") AS rn
  FROM "WorkOrderColumn"
), to_remove AS (
  SELECT "id", "name" FROM ranked WHERE "mappedStatus" IS NULL OR rn > 1
)
UPDATE "WorkOrder" wo
SET "tags" = CASE WHEN tr."name" = ANY(wo."tags") THEN wo."tags" ELSE array_append(wo."tags", tr."name") END,
    "workOrderColumnId" = NULL
FROM to_remove tr
WHERE wo."workOrderColumnId" = tr."id";

WITH ranked AS (
  SELECT "id", "mappedStatus",
         ROW_NUMBER() OVER (PARTITION BY "tenantId", "mappedStatus" ORDER BY "position", "createdAt") AS rn
  FROM "WorkOrderColumn"
)
DELETE FROM "WorkOrderColumn" c
USING ranked r
WHERE c."id" = r."id" AND (r."mappedStatus" IS NULL OR r.rn > 1);

-- 2) Nombres por defecto alineados con los nuevos estados (solo si no se renombraron).
UPDATE "WorkOrderColumn" SET "name" = 'Recibida' WHERE "mappedStatus" = 'RECEIVED' AND "name" = 'Recibido';
UPDATE "WorkOrderColumn" SET "name" = 'En curso' WHERE "mappedStatus" = 'IN_PROGRESS' AND "name" = 'En progreso';
UPDATE "WorkOrderColumn" SET "name" = 'Esperando piezas' WHERE "mappedStatus" = 'WAITING_PARTS' AND "name" = 'Esperando repuestos';
UPDATE "WorkOrderColumn" SET "name" = 'Pendiente de reparación' WHERE "mappedStatus" = 'PENDING_REPAIR' AND "name" = 'Pendiente reparación';
UPDATE "WorkOrderColumn" SET "name" = 'Lista para entregar' WHERE "mappedStatus" = 'DONE' AND "name" = 'Finalizado';
UPDATE "WorkOrderColumn" SET "name" = 'Cancelada' WHERE "mappedStatus" = 'CANCELLED' AND "name" = 'Cancelado';

-- 3) Crear las columnas que falten para los tenants que ya tienen tablero.
INSERT INTO "WorkOrderColumn" ("id", "tenantId", "name", "position", "isArchived", "mappedStatus", "createdAt", "updatedAt")
SELECT 'workflow:' || t."tenantId" || ':' || s.status, t."tenantId", s.name, s.pos, false, s.status::"WorkOrderStatus", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (SELECT DISTINCT "tenantId" FROM "WorkOrderColumn") t
CROSS JOIN (VALUES
  ('RECEIVED', 'Recibida', 0),
  ('PENDING_APPROVAL', 'Pendiente de aprobación', 1),
  ('WAITING_PARTS', 'Esperando piezas', 2),
  ('PENDING_REPAIR', 'Pendiente de reparación', 3),
  ('IN_PROGRESS', 'En curso', 4),
  ('DONE', 'Lista para entregar', 5),
  ('DELIVERED', 'Entregada', 6),
  ('CANCELLED', 'Cancelada', 7)
) AS s(status, name, pos)
WHERE NOT EXISTS (
  SELECT 1 FROM "WorkOrderColumn" c
  WHERE c."tenantId" = t."tenantId" AND c."mappedStatus"::text = s.status
);

-- 4) Orden canónico del ciclo de vida.
UPDATE "WorkOrderColumn" SET "position" = CASE "mappedStatus"
  WHEN 'RECEIVED' THEN 0
  WHEN 'PENDING_APPROVAL' THEN 1
  WHEN 'WAITING_PARTS' THEN 2
  WHEN 'PENDING_REPAIR' THEN 3
  WHEN 'IN_PROGRESS' THEN 4
  WHEN 'DONE' THEN 5
  WHEN 'DELIVERED' THEN 6
  WHEN 'CANCELLED' THEN 7
  ELSE "position" END;

-- 5) La columna de cada OT se deriva de su estado.
UPDATE "WorkOrder" wo
SET "workOrderColumnId" = c."id"
FROM "WorkOrderColumn" c
WHERE c."tenantId" = wo."tenantId" AND c."mappedStatus" = wo."status";

-- 6) Restricciones: una columna por estado.
DROP INDEX IF EXISTS "WorkOrderColumn_tenantId_mappedStatus_idx";
ALTER TABLE "WorkOrderColumn" ALTER COLUMN "mappedStatus" SET NOT NULL;
CREATE UNIQUE INDEX "WorkOrderColumn_tenantId_mappedStatus_key" ON "WorkOrderColumn"("tenantId", "mappedStatus");
