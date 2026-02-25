-- AlterTable
ALTER TABLE "WorkOrder"
  ADD COLUMN "tagColors" JSONB NOT NULL DEFAULT '{}'::jsonb;
