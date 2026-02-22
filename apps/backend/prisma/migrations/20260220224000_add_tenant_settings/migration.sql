-- CreateEnum
CREATE TYPE "AgendaMode" AS ENUM ('CAPACITY', 'MECHANICS', 'BAYS', 'MIXED');

-- CreateEnum
CREATE TYPE "CapacityMode" AS ENUM ('SLOTS', 'DAILY_TOTAL');

-- CreateTable
CREATE TABLE "TenantSettings" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "workdayStartTime" TEXT NOT NULL DEFAULT '08:00',
    "workdayEndTime" TEXT NOT NULL DEFAULT '18:00',
    "slotMinutes" INTEGER NOT NULL DEFAULT 15,
    "agendaMode" "AgendaMode" NOT NULL DEFAULT 'CAPACITY',
    "capacityMode" "CapacityMode" NOT NULL DEFAULT 'SLOTS',
    "defaultDailyCapacityMinutes" INTEGER,
    "trackInventory" BOOLEAN NOT NULL DEFAULT true,
    "allowNegativeStock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantSettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TenantSettings_tenantId_key" ON "TenantSettings"("tenantId");

-- CreateIndex
CREATE INDEX "TenantSettings_tenantId_idx" ON "TenantSettings"("tenantId");

-- AddForeignKey
ALTER TABLE "TenantSettings" ADD CONSTRAINT "TenantSettings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
