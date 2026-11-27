-- CreateEnum
CREATE TYPE "InstanceAlertType" AS ENUM ('SEQ_REGRESSION', 'MULTIPLE_ORIGINS', 'UNKNOWN_TENANT_REF', 'KEY_ROTATION_STALE');

-- AlterTable
ALTER TABLE "Instance" ADD COLUMN     "desiredStateHash" TEXT,
ADD COLUMN     "keyRotationRequestedAt" TIMESTAMP(3),
ADD COLUMN     "lastContactIp" TEXT;

-- AlterTable
ALTER TABLE "ManagedTenant" ADD COLUMN     "adoptionId" TEXT,
ADD COLUMN     "reportedFeatures" TEXT[] DEFAULT ARRAY[]::TEXT[],
ALTER COLUMN "ownerEmail" DROP NOT NULL;

-- CreateTable
CREATE TABLE "InstanceAlert" (
    "id" TEXT NOT NULL,
    "instanceId" TEXT NOT NULL,
    "type" "InstanceAlertType" NOT NULL,
    "detail" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "InstanceAlert_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InstanceAlert_instanceId_resolvedAt_idx" ON "InstanceAlert"("instanceId", "resolvedAt");

-- CreateIndex
CREATE INDEX "InstanceAlert_resolvedAt_createdAt_idx" ON "InstanceAlert"("resolvedAt", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ManagedTenant_instanceId_adoptionId_key" ON "ManagedTenant"("instanceId", "adoptionId");

-- AddForeignKey
ALTER TABLE "InstanceAlert" ADD CONSTRAINT "InstanceAlert_instanceId_fkey" FOREIGN KEY ("instanceId") REFERENCES "Instance"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- ---------------------------------------------------------------------------
-- Reglas que Prisma no expresa (a mano)
-- ---------------------------------------------------------------------------
-- Una sola alerta abierta por instancia y tipo (el heartbeat inserta con ON CONFLICT DO NOTHING).
CREATE UNIQUE INDEX "InstanceAlert_open_instance_type_key"
  ON "InstanceAlert"("instanceId", "type") WHERE "resolvedAt" IS NULL;

-- ---------------------------------------------------------------------------
-- Permisos de platform_runtime (T-0012): UPDATE columna a columna, solo de lo que se escribe.
-- Sin DELETE ni TRUNCATE en ninguna tabla.
-- ---------------------------------------------------------------------------
-- Instance: registro/heartbeat/rotación (contrato) y marca/revocación de clave (panel).
GRANT UPDATE (
  "keyHash", "previousKeyHash", "previousKeyExpiresAt",
  "keyRotationPending", "keyRotationRequestedAt",
  "currentVersion", "lastContactAt", "lastContactIp", "lastReportedState",
  "desiredSeq", "desiredStateHash"
) ON TABLE "Instance" TO platform_runtime;

-- ManagedTenant: lo que informa el heartbeat y la asignación de cliente a un adoptado.
GRANT UPDATE (
  "clientId", "ownerActivated", "reportedActiveUsers", "reportedAt", "reportedFeatures"
) ON TABLE "ManagedTenant" TO platform_runtime;

-- InstanceAlert: solo se crean y se resuelven.
REVOKE ALL ON TABLE "InstanceAlert" FROM platform_runtime;
GRANT SELECT, INSERT ON TABLE "InstanceAlert" TO platform_runtime;
GRANT UPDATE ("resolvedAt") ON TABLE "InstanceAlert" TO platform_runtime;
