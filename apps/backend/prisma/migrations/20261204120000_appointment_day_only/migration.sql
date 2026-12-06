-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "scheduledDate" DATE;

-- AlterTable
ALTER TABLE "WorkSlot" ADD COLUMN     "scheduledDate" DATE;

-- CreateIndex
CREATE INDEX "Appointment_tenantId_scheduledDate_idx" ON "Appointment"("tenantId", "scheduledDate");

-- CreateIndex
CREATE INDEX "WorkSlot_tenantId_scheduledDate_idx" ON "WorkSlot"("tenantId", "scheduledDate");

