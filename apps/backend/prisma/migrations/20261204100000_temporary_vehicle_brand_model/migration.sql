-- AlterTable: marca y modelo opcionales del vehículo temporal (sin ficha).
ALTER TABLE "WorkOrder" ADD COLUMN "vehicleBrandText" TEXT,
ADD COLUMN "vehicleModelText" TEXT;

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN "vehicleBrandText" TEXT,
ADD COLUMN "vehicleModelText" TEXT;
