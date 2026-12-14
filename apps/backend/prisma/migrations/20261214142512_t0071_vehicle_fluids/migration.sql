-- CreateEnum
CREATE TYPE "FluidSource" AS ENUM ('CASTROL', 'TOTALENERGIES', 'IADA');

-- AlterTable
ALTER TABLE "TenantSettings" ADD COLUMN     "fluidsLookupAllowed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "fluidsLookupEnabled" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "VehicleFluidProfile" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "plate" TEXT NOT NULL,
    "source" "FluidSource" NOT NULL,
    "sourceVehicleId" TEXT NOT NULL,
    "vehicleLabel" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VehicleFluidProfile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VehicleFluidProfile_tenantId_idx" ON "VehicleFluidProfile"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "VehicleFluidProfile_tenantId_plate_source_key" ON "VehicleFluidProfile"("tenantId", "plate", "source");

-- AddForeignKey
ALTER TABLE "VehicleFluidProfile" ADD CONSTRAINT "VehicleFluidProfile_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleFluidProfile" ADD CONSTRAINT "VehicleFluidProfile_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
