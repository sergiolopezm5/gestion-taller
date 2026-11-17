-- Estimación de tiempos (histórico propio + IA gratuita).
CREATE TYPE "EstimateSource" AS ENUM ('MANUAL', 'HISTORY', 'TEMPLATE', 'AI');
CREATE TYPE "AiProvider" AS ENUM ('NONE', 'GEMINI', 'OPENAI_COMPATIBLE');

ALTER TABLE "TenantSettings"
  ADD COLUMN "aiProvider" "AiProvider" NOT NULL DEFAULT 'NONE',
  ADD COLUMN "aiModel" TEXT,
  ADD COLUMN "aiBaseUrl" TEXT,
  ADD COLUMN "aiApiKeyEncrypted" TEXT,
  ADD COLUMN "aiApiKeyIv" TEXT,
  ADD COLUMN "aiApiKeyAuthTag" TEXT,
  ADD COLUMN "aiApiKeyPreview" TEXT;

ALTER TABLE "AppointmentJob"
  ADD COLUMN "requiresBay" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "estimateSource" "EstimateSource" NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN "estimateConfidence" TEXT;

ALTER TABLE "WorkOrderService" ADD COLUMN "serviceTemplateId" TEXT;
ALTER TABLE "WorkOrderService"
  ADD CONSTRAINT "WorkOrderService_serviceTemplateId_fkey"
  FOREIGN KEY ("serviceTemplateId") REFERENCES "ServiceTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "JobEstimate" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "jobName" TEXT NOT NULL,
    "vehicleBrand" TEXT,
    "vehicleModel" TEXT,
    "vehicleYear" INTEGER,
    "vehicleEngine" TEXT,
    "source" "EstimateSource" NOT NULL,
    "minutes" INTEGER NOT NULL,
    "confidence" TEXT NOT NULL,
    "requiresBay" BOOLEAN,
    "sampleSize" INTEGER,
    "provider" TEXT,
    "modelName" TEXT,
    "assumptions" TEXT,
    "acceptedMinutes" INTEGER,
    "appointmentJobId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobEstimate_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "JobEstimate_tenantId_fingerprint_source_createdAt_idx" ON "JobEstimate"("tenantId", "fingerprint", "source", "createdAt");
CREATE INDEX "JobEstimate_tenantId_createdAt_idx" ON "JobEstimate"("tenantId", "createdAt");

ALTER TABLE "JobEstimate" ADD CONSTRAINT "JobEstimate_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "JobEstimate" ADD CONSTRAINT "JobEstimate_appointmentJobId_fkey" FOREIGN KEY ("appointmentJobId") REFERENCES "AppointmentJob"("id") ON DELETE SET NULL ON UPDATE CASCADE;
