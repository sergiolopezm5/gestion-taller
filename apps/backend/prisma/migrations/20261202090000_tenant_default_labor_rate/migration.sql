-- AlterTable: tarifa de mano de obra por defecto del taller (opcional).
ALTER TABLE "TenantSettings" ADD COLUMN "defaultLaborRate" DECIMAL(12,2);
