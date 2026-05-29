-- AlterTable
ALTER TABLE "TenantSettings" ADD COLUMN "plateLookupAllowed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "TenantSettings" ADD COLUMN "plateLookupEnabled" BOOLEAN NOT NULL DEFAULT true;
