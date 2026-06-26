ALTER TABLE "WorkOrderServiceLabor"
ADD COLUMN "discountPercent" DECIMAL(5,2);

ALTER TABLE "ServiceTemplateLabor"
ADD COLUMN "discountPercent" DECIMAL(5,2);

UPDATE "WorkOrderServiceLabor"
SET "discountPercent" = LEAST(
  100,
  GREATEST(
    0,
    ROUND(
      (
        COALESCE("discountAmount", 0) /
        NULLIF((COALESCE("billedMinutes", 0)::DECIMAL / 60) * COALESCE("rateSnapshot", 0), 0)
      ) * 100,
      2
    )
  )
)
WHERE "discountAmount" IS NOT NULL
  AND "discountAmount" > 0
  AND "billedMinutes" IS NOT NULL
  AND "rateSnapshot" IS NOT NULL
  AND (("billedMinutes"::DECIMAL / 60) * "rateSnapshot") > 0;

UPDATE "ServiceTemplateLabor"
SET "discountPercent" = LEAST(
  100,
  GREATEST(
    0,
    ROUND(
      (
        COALESCE("discountAmount", 0) /
        NULLIF((COALESCE("billedMinutes", 0)::DECIMAL / 60) * COALESCE("rateSnapshot", 0), 0)
      ) * 100,
      2
    )
  )
)
WHERE "discountAmount" IS NOT NULL
  AND "discountAmount" > 0
  AND "billedMinutes" IS NOT NULL
  AND "rateSnapshot" IS NOT NULL
  AND (("billedMinutes"::DECIMAL / 60) * "rateSnapshot") > 0;

UPDATE "WorkOrderPart"
SET "saleDiscountPercent" = LEAST(
  100,
  GREATEST(
    0,
    ROUND(
      (
        COALESCE("saleDiscountAmount", "discountAmount", 0) /
        NULLIF("quantity" * COALESCE("saleUnitPriceSnapshot", "unitPriceSnapshot", 0), 0)
      ) * 100,
      2
    )
  )
)
WHERE "saleDiscountPercent" IS NULL
  AND COALESCE("saleDiscountAmount", "discountAmount", 0) > 0
  AND ("quantity" * COALESCE("saleUnitPriceSnapshot", "unitPriceSnapshot", 0)) > 0;
