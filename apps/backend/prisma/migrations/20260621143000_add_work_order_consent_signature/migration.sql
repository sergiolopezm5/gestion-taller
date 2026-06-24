CREATE TYPE "WorkOrderConsentCaptureMethod" AS ENUM ('CANVAS', 'HARDWARE');

CREATE TABLE "WorkOrderConsent" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "signatureImageDataUrl" TEXT NOT NULL,
    "signatureMimeType" TEXT NOT NULL,
    "signerName" TEXT,
    "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "capturedByUserId" TEXT,
    "captureMethod" "WorkOrderConsentCaptureMethod" NOT NULL DEFAULT 'CANVAS',
    "deviceMetadata" JSONB,
    "consentTextSnapshot" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkOrderConsent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WorkOrderConsent_workOrderId_key" ON "WorkOrderConsent"("workOrderId");
CREATE INDEX "WorkOrderConsent_tenantId_idx" ON "WorkOrderConsent"("tenantId");
CREATE INDEX "WorkOrderConsent_tenantId_signedAt_idx" ON "WorkOrderConsent"("tenantId", "signedAt");
CREATE INDEX "WorkOrderConsent_tenantId_capturedByUserId_idx" ON "WorkOrderConsent"("tenantId", "capturedByUserId");

ALTER TABLE "WorkOrderConsent" ADD CONSTRAINT "WorkOrderConsent_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WorkOrderConsent" ADD CONSTRAINT "WorkOrderConsent_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkOrderConsent" ADD CONSTRAINT "WorkOrderConsent_capturedByUserId_fkey" FOREIGN KEY ("capturedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
