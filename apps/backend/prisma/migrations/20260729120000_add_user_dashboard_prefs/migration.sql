-- CreateTable
CREATE TABLE "UserDashboardPrefs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "layout" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserDashboardPrefs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserDashboardPrefs_tenantId_userId_key" ON "UserDashboardPrefs"("tenantId", "userId");

-- CreateIndex
CREATE INDEX "UserDashboardPrefs_tenantId_idx" ON "UserDashboardPrefs"("tenantId");

-- CreateIndex
CREATE INDEX "UserDashboardPrefs_userId_idx" ON "UserDashboardPrefs"("userId");

-- AddForeignKey
ALTER TABLE "UserDashboardPrefs" ADD CONSTRAINT "UserDashboardPrefs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserDashboardPrefs" ADD CONSTRAINT "UserDashboardPrefs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
