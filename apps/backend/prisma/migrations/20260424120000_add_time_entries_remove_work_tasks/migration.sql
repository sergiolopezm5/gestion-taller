-- DropForeignKey
ALTER TABLE "WorkTask" DROP CONSTRAINT "WorkTask_assignedUserId_fkey";

-- DropForeignKey
ALTER TABLE "WorkTask" DROP CONSTRAINT "WorkTask_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "WorkTask" DROP CONSTRAINT "WorkTask_workOrderId_fkey";

-- DropTable
DROP TABLE "WorkTask";

-- DropEnum
DROP TYPE "WorkTaskStatus";

-- CreateTable
CREATE TABLE "TimeEntry" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workOrderServiceId" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TimeEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TimeEntry_tenantId_idx" ON "TimeEntry"("tenantId");

-- CreateIndex
CREATE INDEX "TimeEntry_tenantId_workOrderId_idx" ON "TimeEntry"("tenantId", "workOrderId");

-- CreateIndex
CREATE INDEX "TimeEntry_tenantId_userId_idx" ON "TimeEntry"("tenantId", "userId");

-- CreateIndex
CREATE INDEX "TimeEntry_tenantId_finishedAt_idx" ON "TimeEntry"("tenantId", "finishedAt");

-- AddForeignKey
ALTER TABLE "TimeEntry" ADD CONSTRAINT "TimeEntry_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeEntry" ADD CONSTRAINT "TimeEntry_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeEntry" ADD CONSTRAINT "TimeEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeEntry" ADD CONSTRAINT "TimeEntry_workOrderServiceId_fkey" FOREIGN KEY ("workOrderServiceId") REFERENCES "WorkOrderService"("id") ON DELETE SET NULL ON UPDATE CASCADE;
