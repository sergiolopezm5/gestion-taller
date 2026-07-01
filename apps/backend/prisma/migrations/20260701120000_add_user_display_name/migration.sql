ALTER TABLE "User" ADD COLUMN "displayName" TEXT;

CREATE INDEX "TimeEntry_tenantId_startedAt_idx"
ON "TimeEntry"("tenantId", "startedAt");
