-- Pantallas TV del taller (enlace de solo lectura con token).
CREATE TABLE "DisplayScreen" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tokenPreview" TEXT NOT NULL,
    "lastSeenAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "DisplayScreen_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DisplayScreen_tokenHash_key" ON "DisplayScreen"("tokenHash");
CREATE INDEX "DisplayScreen_tenantId_idx" ON "DisplayScreen"("tenantId");
ALTER TABLE "DisplayScreen" ADD CONSTRAINT "DisplayScreen_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
