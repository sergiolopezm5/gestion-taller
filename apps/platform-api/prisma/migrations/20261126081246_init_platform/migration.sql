-- CreateEnum
CREATE TYPE "TeamRole" AS ENUM ('OWNER', 'SUPPORT');

-- CreateEnum
CREATE TYPE "SessionStage" AS ENUM ('PARTIAL', 'FULL');

-- CreateTable
CREATE TABLE "TeamUser" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "TeamRole" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
    "temporaryPasswordExpiresAt" TIMESTAMP(3),
    "totpSecretEnc" TEXT,
    "totpPendingSecretEnc" TEXT,
    "lastTotpStep" INTEGER,
    "recoveryCodeHashes" TEXT[],
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeamUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHmac" TEXT NOT NULL,
    "stage" "SessionStage" NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "reauthAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "ip" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT,
    "entityId" TEXT,
    "before" JSONB,
    "after" JSONB,
    "ip" TEXT,
    "userAgent" TEXT,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TeamUser_email_key" ON "TeamUser"("email");

-- CreateIndex
CREATE UNIQUE INDEX "TeamSession_tokenHmac_key" ON "TeamSession"("tokenHmac");

-- CreateIndex
CREATE INDEX "TeamSession_userId_idx" ON "TeamSession"("userId");

-- CreateIndex
CREATE INDEX "TeamSession_expiresAt_idx" ON "TeamSession"("expiresAt");

-- CreateIndex
CREATE INDEX "AuditEvent_createdAt_idx" ON "AuditEvent"("createdAt");

-- CreateIndex
CREATE INDEX "AuditEvent_actorId_createdAt_idx" ON "AuditEvent"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditEvent_action_createdAt_idx" ON "AuditEvent"("action", "createdAt");

-- AddForeignKey
ALTER TABLE "TeamSession" ADD CONSTRAINT "TeamSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "TeamUser"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "TeamUser"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ---------------------------------------------------------------------------
-- Rol de runtime (lo usa platform-api). Las tablas son del rol de migración.
-- NOLOGIN: platform-migrate le da LOGIN y contraseña desde el entorno
-- (prisma/scripts/grant-runtime-login.cjs). La contraseña NO va en la migración.
-- Requiere que el rol de migración pueda crear roles (CREATEROLE o superusuario).
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'platform_runtime') THEN
    CREATE ROLE platform_runtime NOLOGIN;
  END IF;
END
$$;

-- Nadie del público puede crear objetos en el schema (en PG < 15 es el valor por defecto).
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO platform_runtime;

-- Auditoría: solo inserción y lectura. Sin UPDATE, DELETE ni TRUNCATE.
REVOKE ALL ON TABLE "AuditEvent" FROM platform_runtime;
GRANT SELECT, INSERT ON TABLE "AuditEvent" TO platform_runtime;

-- TeamUser y TeamSession: UPDATE solo por columnas, sin `id` ni `createdAt`
-- (así no se puede reescribir el id de un usuario y romper la trazabilidad de la auditoría).
REVOKE ALL ON TABLE "TeamUser", "TeamSession" FROM platform_runtime;
GRANT SELECT, INSERT ON TABLE "TeamUser", "TeamSession" TO platform_runtime;
GRANT UPDATE (
  "name", "passwordHash", "role", "active", "mustChangePassword", "temporaryPasswordExpiresAt",
  "totpSecretEnc", "totpPendingSecretEnc", "lastTotpStep", "recoveryCodeHashes",
  "failedAttempts", "lockedUntil", "lastLoginAt", "updatedAt"
) ON TABLE "TeamUser" TO platform_runtime;
GRANT UPDATE ("expiresAt", "reauthAt", "revokedAt") ON TABLE "TeamSession" TO platform_runtime;
-- Las sesiones caducadas se purgan desde la API.
GRANT DELETE ON TABLE "TeamSession" TO platform_runtime;
