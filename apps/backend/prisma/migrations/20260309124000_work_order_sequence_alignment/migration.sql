-- Align DocumentSequence for WORK_ORDER after backfill
WITH aggregates AS (
  SELECT
    "tenantId",
    EXTRACT(YEAR FROM "createdAt")::INTEGER AS "year",
    MAX(CAST(RIGHT("internalNumber", 6) AS INTEGER)) AS "maxSeq"
  FROM "WorkOrder"
  GROUP BY "tenantId", EXTRACT(YEAR FROM "createdAt")::INTEGER
)
INSERT INTO "DocumentSequence" (
  "id",
  "tenantId",
  "documentType",
  "year",
  "nextNumber",
  "createdAt",
  "updatedAt"
)
SELECT
  md5(CONCAT(aggregates."tenantId", '|WORK_ORDER|', aggregates."year"::TEXT)),
  aggregates."tenantId",
  'WORK_ORDER'::"DocumentType",
  aggregates."year",
  aggregates."maxSeq" + 1,
  NOW(),
  NOW()
FROM aggregates
ON CONFLICT ("tenantId", "documentType", "year") DO UPDATE
SET
  "nextNumber" = GREATEST("DocumentSequence"."nextNumber", EXCLUDED."nextNumber"),
  "updatedAt" = NOW();
