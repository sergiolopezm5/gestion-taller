-- CreateEnum
CREATE TYPE "WorkflowViewMode" AS ENUM ('COLUMNS', 'LIST');

-- AlterTable
ALTER TABLE "UserWorkOrderCardPrefs"
  ADD COLUMN "workflowViewMode" "WorkflowViewMode" NOT NULL DEFAULT 'COLUMNS',
  ADD COLUMN "workflowListVisibleColumns" JSONB;
