-- CreateEnum
CREATE TYPE "ClientStatus" AS ENUM ('ACTIVE', 'DELETED');

-- CreateEnum
CREATE TYPE "InstanceType" AS ENUM ('SAAS', 'DEDICATED');

-- CreateEnum
CREATE TYPE "InstanceStatus" AS ENUM ('PENDING_REGISTRATION', 'ACTIVE', 'SUSPENDED', 'DELETED');

-- CreateEnum
CREATE TYPE "ManagedTenantStatus" AS ENUM ('PENDING', 'ACTIVE', 'SUSPENDED', 'DELETED', 'ADOPTED');

-- CreateTable
CREATE TABLE "Client" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "taxId" TEXT,
    "contactName" TEXT,
    "contactEmail" TEXT,
    "contactPhone" TEXT,
    "notes" TEXT,
    "status" "ClientStatus" NOT NULL DEFAULT 'ACTIVE',
    "statusReason" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Client_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Instance" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "InstanceType" NOT NULL,
    "status" "InstanceStatus" NOT NULL DEFAULT 'PENDING_REGISTRATION',
    "clientId" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'Europe/Madrid',
    "updateDeadlineDays" INTEGER NOT NULL DEFAULT 7,
    "updateWindow" TEXT NOT NULL DEFAULT '03:00-05:00',
    "registrationTokenHash" TEXT,
    "registrationTokenExpiresAt" TIMESTAMP(3),
    "keyHash" TEXT,
    "previousKeyHash" TEXT,
    "previousKeyExpiresAt" TIMESTAMP(3),
    "keyRotationPending" BOOLEAN NOT NULL DEFAULT false,
    "currentVersion" TEXT,
    "lastContactAt" TIMESTAMP(3),
    "lastReportedState" JSONB,
    "desiredSeq" INTEGER NOT NULL DEFAULT 0,
    "statusReason" TEXT,
    "statusChangedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Instance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ManagedTenant" (
    "id" TEXT NOT NULL,
    "instanceId" TEXT NOT NULL,
    "clientId" TEXT,
    "name" TEXT NOT NULL,
    "platformRef" TEXT NOT NULL,
    "ownerEmail" TEXT NOT NULL,
    "activationCodeHash" TEXT,
    "activationCodeExpiresAt" TIMESTAMP(3),
    "ownerActivated" BOOLEAN NOT NULL DEFAULT false,
    "status" "ManagedTenantStatus" NOT NULL DEFAULT 'PENDING',
    "reportedActiveUsers" INTEGER,
    "reportedAt" TIMESTAMP(3),
    "statusReason" TEXT,
    "statusChangedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ManagedTenant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Client_taxId_idx" ON "Client"("taxId");

-- CreateIndex
CREATE INDEX "Client_status_createdAt_idx" ON "Client"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Instance_clientId_idx" ON "Instance"("clientId");

-- CreateIndex
CREATE INDEX "Instance_status_createdAt_idx" ON "Instance"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ManagedTenant_platformRef_key" ON "ManagedTenant"("platformRef");

-- CreateIndex
CREATE INDEX "ManagedTenant_instanceId_status_idx" ON "ManagedTenant"("instanceId", "status");

-- CreateIndex
CREATE INDEX "ManagedTenant_clientId_idx" ON "ManagedTenant"("clientId");

-- AddForeignKey
ALTER TABLE "Instance" ADD CONSTRAINT "Instance_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ManagedTenant" ADD CONSTRAINT "ManagedTenant_instanceId_fkey" FOREIGN KEY ("instanceId") REFERENCES "Instance"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ManagedTenant" ADD CONSTRAINT "ManagedTenant_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ---------------------------------------------------------------------------
-- Reglas que Prisma no expresa (a mano)
-- ---------------------------------------------------------------------------
-- Solo una instancia SaaS no borrada.
CREATE UNIQUE INDEX "Instance_single_saas_key" ON "Instance"("type") WHERE "type" = 'SAAS' AND "status" <> 'DELETED';

-- La SaaS no tiene cliente; las dedicadas siempre.
ALTER TABLE "Instance" ADD CONSTRAINT "Instance_type_client_check"
  CHECK (("type" = 'SAAS' AND "clientId" IS NULL) OR ("type" = 'DEDICATED' AND "clientId" IS NOT NULL));

-- ---------------------------------------------------------------------------
-- Permisos de platform_runtime (mínimo privilegio, tabla a tabla).
-- Sin DELETE ni TRUNCATE: el borrado es lógico (D-026). UPDATE solo de las columnas
-- que escribe T-0005; las de clave y heartbeat se conceden en la migración de T-0012.
-- ---------------------------------------------------------------------------
REVOKE ALL ON TABLE "Client" FROM platform_runtime;
GRANT SELECT, INSERT ON TABLE "Client" TO platform_runtime;
GRANT UPDATE (
  "name", "taxId", "contactName", "contactEmail", "contactPhone", "notes",
  "status", "statusReason", "deletedAt", "updatedAt"
) ON TABLE "Client" TO platform_runtime;

REVOKE ALL ON TABLE "Instance" FROM platform_runtime;
GRANT SELECT, INSERT ON TABLE "Instance" TO platform_runtime;
GRANT UPDATE (
  "name", "status", "timezone", "updateDeadlineDays", "updateWindow",
  "registrationTokenHash", "registrationTokenExpiresAt",
  "statusReason", "statusChangedAt", "deletedAt", "updatedAt"
) ON TABLE "Instance" TO platform_runtime;

REVOKE ALL ON TABLE "ManagedTenant" FROM platform_runtime;
GRANT SELECT, INSERT ON TABLE "ManagedTenant" TO platform_runtime;
GRANT UPDATE (
  "name", "status", "activationCodeHash", "activationCodeExpiresAt",
  "statusReason", "statusChangedAt", "deletedAt", "updatedAt"
) ON TABLE "ManagedTenant" TO platform_runtime;
