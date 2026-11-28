-- CreateEnum
CREATE TYPE "LicenseScope" AS ENUM ('TENANT', 'INSTANCE');

-- CreateTable
CREATE TABLE "Plan" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "features" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "maxUsers" INTEGER,
    "maxTenants" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Plan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "License" (
    "id" TEXT NOT NULL,
    "scope" "LicenseScope" NOT NULL,
    "planId" TEXT NOT NULL,
    "instanceId" TEXT,
    "tenantId" TEXT,
    "clientId" TEXT NOT NULL,
    "featureOverrides" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "License_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Plan_code_key" ON "Plan"("code");

-- CreateIndex
CREATE UNIQUE INDEX "License_instanceId_key" ON "License"("instanceId");

-- CreateIndex
CREATE UNIQUE INDEX "License_tenantId_key" ON "License"("tenantId");

-- CreateIndex
CREATE INDEX "License_planId_idx" ON "License"("planId");

-- CreateIndex
CREATE INDEX "License_clientId_idx" ON "License"("clientId");

-- AddForeignKey
ALTER TABLE "License" ADD CONSTRAINT "License_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "License" ADD CONSTRAINT "License_instanceId_fkey" FOREIGN KEY ("instanceId") REFERENCES "Instance"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "License" ADD CONSTRAINT "License_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "ManagedTenant"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "License" ADD CONSTRAINT "License_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ---------------------------------------------------------------------------
-- Reglas que Prisma no expresa (a mano)
-- ---------------------------------------------------------------------------
ALTER TABLE "Plan" ADD CONSTRAINT "Plan_code_check" CHECK ("code" ~ '^[A-Z0-9_]{2,32}$');
ALTER TABLE "Plan" ADD CONSTRAINT "Plan_features_check" CHECK ("features" IS NOT NULL);
ALTER TABLE "Plan" ADD CONSTRAINT "Plan_maxUsers_check" CHECK ("maxUsers" IS NULL OR "maxUsers" >= 1);
ALTER TABLE "Plan" ADD CONSTRAINT "Plan_maxTenants_check" CHECK ("maxTenants" IS NULL OR "maxTenants" >= 1);

-- Como mucho un plan predeterminado (licencia automática).
CREATE UNIQUE INDEX "Plan_single_default_key" ON "Plan"("isDefault") WHERE "isDefault";

-- Exactamente uno de instanceId/tenantId, según el ámbito.
ALTER TABLE "License" ADD CONSTRAINT "License_scope_target_check" CHECK (
  ("scope" = 'INSTANCE' AND "instanceId" IS NOT NULL AND "tenantId" IS NULL)
  OR ("scope" = 'TENANT' AND "tenantId" IS NOT NULL AND "instanceId" IS NULL)
);
ALTER TABLE "License" ADD CONSTRAINT "License_overrides_check"
  CHECK (jsonb_typeof("featureOverrides") = 'object');

-- ---------------------------------------------------------------------------
-- Planes de partida (T-0006): activos, sin límites y sin marcar como predeterminados.
-- Las features son el catálogo FEATURES del contrato (un test comprueba que coinciden).
-- ---------------------------------------------------------------------------
INSERT INTO "Plan" ("id", "code", "name", "features", "updatedAt") VALUES
  (gen_random_uuid()::text, 'BASE', 'Base', ARRAY[]::TEXT[], CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'COMPLETO', 'Completo', ARRAY['plateLookup', 'aiEstimation']::TEXT[], CURRENT_TIMESTAMP);

-- ---------------------------------------------------------------------------
-- Permisos de platform_runtime (mínimo privilegio). Sin DELETE ni TRUNCATE: un plan se
-- desactiva y una licencia se revoca en T-0014. `code`, `scope`, `instanceId`, `tenantId` y
-- `clientId` no se pueden modificar una vez creados.
-- ---------------------------------------------------------------------------
REVOKE ALL ON TABLE "Plan" FROM platform_runtime;
GRANT SELECT, INSERT ON TABLE "Plan" TO platform_runtime;
GRANT UPDATE (
  "name", "features", "maxUsers", "maxTenants", "active", "isDefault", "updatedAt"
) ON TABLE "Plan" TO platform_runtime;

REVOKE ALL ON TABLE "License" FROM platform_runtime;
GRANT SELECT, INSERT ON TABLE "License" TO platform_runtime;
GRANT UPDATE ("planId", "featureOverrides", "updatedAt") ON TABLE "License" TO platform_runtime;
