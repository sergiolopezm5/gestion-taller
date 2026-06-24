ALTER TABLE "WorkOrder"
  ADD COLUMN "estimatedMinutes" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "workedMinutes" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "billedMinutes" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "WorkOrderService"
  ADD COLUMN "estimatedMinutes" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "workedMinutes" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "billedMinutes" INTEGER NOT NULL DEFAULT 0;

UPDATE "WorkOrderService" svc
SET
  "estimatedMinutes" = COALESCE(agg."estimatedMinutes", 0),
  "billedMinutes" = COALESCE(agg."billedMinutes", 0)
FROM (
  SELECT
    labor."serviceId",
    SUM(COALESCE(labor."estimatedMinutes", 0))::INTEGER AS "estimatedMinutes",
    SUM(COALESCE(labor."billedMinutes", 0))::INTEGER AS "billedMinutes"
  FROM "WorkOrderServiceLabor" labor
  WHERE labor."serviceId" IS NOT NULL
  GROUP BY labor."serviceId"
) agg
WHERE svc."id" = agg."serviceId";

UPDATE "WorkOrder" wo
SET
  "estimatedMinutes" = COALESCE(agg."estimatedMinutes", 0),
  "billedMinutes" = COALESCE(agg."billedMinutes", 0)
FROM (
  SELECT
    labor."workOrderId",
    SUM(COALESCE(labor."estimatedMinutes", 0))::INTEGER AS "estimatedMinutes",
    SUM(COALESCE(labor."billedMinutes", 0))::INTEGER AS "billedMinutes"
  FROM "WorkOrderServiceLabor" labor
  GROUP BY labor."workOrderId"
) agg
WHERE wo."id" = agg."workOrderId";

UPDATE "WorkOrderService" svc
SET "workedMinutes" = COALESCE(agg."workedMinutes", 0)
FROM (
  SELECT
    entry."workOrderServiceId",
    SUM(
      GREATEST(
        FLOOR(EXTRACT(EPOCH FROM (COALESCE(entry."finishedAt", NOW()) - entry."startedAt")) / 60),
        0
      )
    )::INTEGER AS "workedMinutes"
  FROM "TimeEntry" entry
  WHERE entry."workOrderServiceId" IS NOT NULL
  GROUP BY entry."workOrderServiceId"
) agg
WHERE svc."id" = agg."workOrderServiceId";

UPDATE "WorkOrder" wo
SET "workedMinutes" = COALESCE(agg."workedMinutes", 0)
FROM (
  SELECT
    entry."workOrderId",
    SUM(
      GREATEST(
        FLOOR(EXTRACT(EPOCH FROM (COALESCE(entry."finishedAt", NOW()) - entry."startedAt")) / 60),
        0
      )
    )::INTEGER AS "workedMinutes"
  FROM "TimeEntry" entry
  GROUP BY entry."workOrderId"
) agg
WHERE wo."id" = agg."workOrderId";
