-- CreateEnum
CREATE TYPE "CustomerType" AS ENUM ('INDIVIDUAL', 'COMPANY');

-- CreateEnum
CREATE TYPE "FuelType" AS ENUM ('GASOLINE', 'DIESEL', 'ELECTRIC', 'HYBRID', 'LPG', 'OTHER');

-- AlterTable Customer
ALTER TABLE "Customer"
  ADD COLUMN "customerType" "CustomerType" NOT NULL DEFAULT 'INDIVIDUAL',
  ADD COLUMN "companyName"  TEXT,
  ADD COLUMN "nif"          TEXT,
  ADD COLUMN "phone2"       TEXT,
  ADD COLUMN "address"      TEXT,
  ADD COLUMN "city"         TEXT,
  ADD COLUMN "province"     TEXT,
  ADD COLUMN "postalCode"   TEXT,
  ADD COLUMN "country"      TEXT DEFAULT 'España',
  ADD COLUMN "notes"        TEXT,
  ADD COLUMN "isActive"     BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "updatedAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable Vehicle
ALTER TABLE "Vehicle"
  ADD COLUMN "year"               INTEGER,
  ADD COLUMN "color"              TEXT,
  ADD COLUMN "fuelType"           "FuelType",
  ADD COLUMN "engineCc"           INTEGER,
  ADD COLUMN "engineType"         TEXT,
  ADD COLUMN "notes"              TEXT,
  ADD COLUMN "itvExpiryDate"      TIMESTAMP(3),
  ADD COLUMN "insuranceExpiryDate" TIMESTAMP(3),
  ADD COLUMN "currentKm"          INTEGER,
  ADD COLUMN "updatedAt"          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable TenantSettings
ALTER TABLE "TenantSettings"
  ADD COLUMN "companyName"       TEXT,
  ADD COLUMN "companyCif"        TEXT,
  ADD COLUMN "companyAddress"    TEXT,
  ADD COLUMN "companyCity"       TEXT,
  ADD COLUMN "companyPostalCode" TEXT,
  ADD COLUMN "companyProvince"   TEXT,
  ADD COLUMN "companyPhone"      TEXT,
  ADD COLUMN "companyEmail"      TEXT,
  ADD COLUMN "companyLogoUrl"    TEXT,
  ADD COLUMN "defaultIvaPercent" DECIMAL(5,2) NOT NULL DEFAULT 21.00,
  ADD COLUMN "invoiceFooterText" TEXT;

-- CreateIndex
CREATE INDEX "Customer_tenantId_isActive_idx" ON "Customer"("tenantId", "isActive");
