-- T-0054 · Servicio principal por OT (D-312).
-- Aditiva: columna nueva + backfill de datos + índice único parcial. Todo se resuelve por
-- "workOrderId" y con el mismo "tenantId" en cada unión: nunca se cruzan tenants. No se tocan
-- importes ni snapshots (ni los de las OT facturadas); solo se reasigna el servicio de las líneas
-- y se suman sus minutos al servicio para que los totales de la OT no cambien.

-- 1) Columna.
ALTER TABLE "WorkOrderService" ADD COLUMN "isDefault" BOOLEAN NOT NULL DEFAULT false;

-- 2) OT sin ningún servicio: se crea uno (sin nombre) que será el principal.
INSERT INTO "WorkOrderService"
  ("id", "tenantId", "workOrderId", "name", "status", "tags", "position", "updatedAt")
SELECT
  gen_random_uuid()::text,
  wo."tenantId",
  wo."id",
  '',
  CASE
    WHEN wo."invoicedAt" IS NOT NULL OR wo."status" IN ('DONE', 'DELIVERED', 'CANCELLED')
      THEN 'DONE'::"WorkOrderServiceStatus"
    ELSE 'DRAFT'::"WorkOrderServiceStatus"
  END,
  ARRAY[]::text[],
  0,
  now()
FROM "WorkOrder" wo
WHERE NOT EXISTS (
  SELECT 1 FROM "WorkOrderService" s
  WHERE s."workOrderId" = wo."id" AND s."tenantId" = wo."tenantId"
);

-- 3) Principal = servicio de menor (position, createdAt, id) de cada OT.
UPDATE "WorkOrderService" s
SET "isDefault" = true
FROM (
  SELECT DISTINCT ON ("workOrderId") "id"
  FROM "WorkOrderService"
  ORDER BY "workOrderId", "position", "createdAt", "id"
) first_service
WHERE s."id" = first_service."id";

-- El principal que se llamaba «Servicio» (nombre puesto por defecto) pasa a no tener nombre.
UPDATE "WorkOrderService"
SET "name" = ''
WHERE "isDefault" AND lower(btrim("name")) = 'servicio';

-- 4) OT con un único servicio: todo lo suelto pasa a él.
-- 4a) Minutos: el servicio absorbe los de las líneas que recibe (estimada, facturada y trabajada).
WITH single AS (
  SELECT "workOrderId" FROM "WorkOrderService" GROUP BY "workOrderId" HAVING count(*) = 1
),
labor_sum AS (
  SELECT l."workOrderId", l."tenantId",
         COALESCE(sum(l."estimatedMinutes"), 0)::int AS est,
         COALESCE(sum(l."billedMinutes"), 0)::int AS billed
  FROM "WorkOrderServiceLabor" l
  WHERE l."serviceId" IS NULL AND l."workOrderId" IN (SELECT "workOrderId" FROM single)
  GROUP BY l."workOrderId", l."tenantId"
),
worked_sum AS (
  SELECT t."workOrderId", t."tenantId",
         COALESCE(sum(floor(extract(epoch FROM (t."finishedAt" - t."startedAt")) / 60))
           FILTER (WHERE t."finishedAt" > t."startedAt"), 0)::int AS worked
  FROM "TimeEntry" t
  WHERE t."workOrderServiceId" IS NULL AND t."finishedAt" IS NOT NULL
    AND t."workOrderId" IN (SELECT "workOrderId" FROM single)
  GROUP BY t."workOrderId", t."tenantId"
)
UPDATE "WorkOrderService" s
SET "estimatedMinutes" = s."estimatedMinutes" + COALESCE(ls.est, 0),
    "billedMinutes" = s."billedMinutes" + COALESCE(ls.billed, 0),
    "workedMinutes" = s."workedMinutes" + COALESCE(ws.worked, 0)
FROM single
LEFT JOIN labor_sum ls ON ls."workOrderId" = single."workOrderId"
LEFT JOIN worked_sum ws ON ws."workOrderId" = single."workOrderId"
WHERE s."workOrderId" = single."workOrderId"
  AND (ls."tenantId" IS NULL OR ls."tenantId" = s."tenantId")
  AND (ws."tenantId" IS NULL OR ws."tenantId" = s."tenantId")
  AND (ls."workOrderId" IS NOT NULL OR ws."workOrderId" IS NOT NULL);

-- 4b) M.O. sin servicio -> principal, colocadas al final de las que ya tiene.
WITH single AS (
  SELECT "workOrderId" FROM "WorkOrderService" GROUP BY "workOrderId" HAVING count(*) = 1
),
moved AS (
  SELECT l."id", s."id" AS service_id,
         COALESCE((SELECT max(x."position") FROM "WorkOrderServiceLabor" x WHERE x."serviceId" = s."id"), -1)
           + row_number() OVER (PARTITION BY l."workOrderId" ORDER BY l."position", l."createdAt", l."id") AS new_position
  FROM "WorkOrderServiceLabor" l
  JOIN "WorkOrderService" s
    ON s."workOrderId" = l."workOrderId" AND s."tenantId" = l."tenantId" AND s."isDefault"
  WHERE l."serviceId" IS NULL AND l."workOrderId" IN (SELECT "workOrderId" FROM single)
)
UPDATE "WorkOrderServiceLabor" l
SET "serviceId" = moved.service_id, "position" = moved.new_position
FROM moved
WHERE l."id" = moved."id";

-- 4c) Piezas ligadas a una M.O. siguen el servicio de esa M.O.
UPDATE "WorkOrderPart" p
SET "serviceId" = l."serviceId"
FROM "WorkOrderServiceLabor" l
WHERE p."laborId" = l."id" AND p."tenantId" = l."tenantId" AND p."workOrderId" = l."workOrderId"
  AND p."serviceId" IS DISTINCT FROM l."serviceId"
  AND p."workOrderId" IN (
    SELECT "workOrderId" FROM "WorkOrderService" GROUP BY "workOrderId" HAVING count(*) = 1
  );

-- 4d) Piezas sueltas sin servicio -> principal, al final.
WITH single AS (
  SELECT "workOrderId" FROM "WorkOrderService" GROUP BY "workOrderId" HAVING count(*) = 1
),
moved AS (
  SELECT p."id", s."id" AS service_id,
         COALESCE((SELECT max(x."position") FROM "WorkOrderPart" x WHERE x."serviceId" = s."id"), -1)
           + row_number() OVER (PARTITION BY p."workOrderId" ORDER BY p."position", p."createdAt", p."id") AS new_position
  FROM "WorkOrderPart" p
  JOIN "WorkOrderService" s
    ON s."workOrderId" = p."workOrderId" AND s."tenantId" = p."tenantId" AND s."isDefault"
  WHERE p."serviceId" IS NULL AND p."laborId" IS NULL
    AND p."workOrderId" IN (SELECT "workOrderId" FROM single)
)
UPDATE "WorkOrderPart" p
SET "serviceId" = moved.service_id, "position" = moved.new_position
FROM moved
WHERE p."id" = moved."id";

-- 4e) Fichajes sin servicio -> principal.
UPDATE "TimeEntry" t
SET "workOrderServiceId" = s."id"
FROM "WorkOrderService" s
WHERE t."workOrderServiceId" IS NULL
  AND s."workOrderId" = t."workOrderId" AND s."tenantId" = t."tenantId" AND s."isDefault"
  AND t."workOrderId" IN (
    SELECT "workOrderId" FROM "WorkOrderService" GROUP BY "workOrderId" HAVING count(*) = 1
  );

-- 5) Exactamente un principal por OT (Prisma no describe índices parciales; igual que los de Material).
CREATE UNIQUE INDEX "WorkOrderService_workOrderId_isDefault_key"
  ON "WorkOrderService"("workOrderId") WHERE "isDefault";
