-- CreateTable
CREATE TABLE "TenantBranding" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "appKey" VARCHAR(32) NOT NULL,
    "appShortName" VARCHAR(12),
    "logoVersion" INTEGER NOT NULL DEFAULT 0,
    "logoPng" BYTEA,
    "icon192Png" BYTEA,
    "icon512Png" BYTEA,
    "maskable512Png" BYTEA,
    "appleTouch180Png" BYTEA,
    "favicon32Png" BYTEA,
    "logoUpdatedAt" TIMESTAMP(3),
    "logoUpdatedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantBranding_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TenantBranding_tenantId_key" ON "TenantBranding"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "TenantBranding_appKey_key" ON "TenantBranding"("appKey");

-- AddForeignKey
ALTER TABLE "TenantBranding" ADD CONSTRAINT "TenantBranding_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

