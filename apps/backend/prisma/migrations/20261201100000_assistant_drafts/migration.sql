-- CreateEnum
CREATE TYPE "VoiceSttProvider" AS ENUM ('BROWSER', 'GROQ_WHISPER', 'GEMINI', 'OPENAI');

-- CreateEnum
CREATE TYPE "AssistantDraftStatus" AS ENUM ('OPEN', 'PENDING_APPROVAL', 'APPLIED', 'REJECTED', 'DISCARDED');

-- CreateEnum
CREATE TYPE "AssistantDraftSource" AS ENUM ('VOICE_CLOUD', 'VOICE_BROWSER', 'TEXT');

-- AlterTable
ALTER TABLE "TenantSettings" ADD COLUMN     "voiceAiAllowed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "voiceAssistantEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "voiceSttApiKeyAuthTag" TEXT,
ADD COLUMN     "voiceSttApiKeyEncrypted" TEXT,
ADD COLUMN     "voiceSttApiKeyIv" TEXT,
ADD COLUMN     "voiceSttApiKeyPreview" TEXT,
ADD COLUMN     "voiceSttModel" TEXT,
ADD COLUMN     "voiceSttProvider" "VoiceSttProvider";

-- CreateTable
CREATE TABLE "AssistantDraft" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "authorRole" "Role" NOT NULL,
    "source" "AssistantDraftSource" NOT NULL,
    "sttProvider" "VoiceSttProvider",
    "usedAi" BOOLEAN NOT NULL DEFAULT false,
    "transcript" TEXT NOT NULL,
    "contextWorkOrderId" TEXT,
    "workOrderId" TEXT,
    "actions" JSONB NOT NULL,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "status" "AssistantDraftStatus" NOT NULL DEFAULT 'OPEN',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "applyingAt" TIMESTAMP(3),
    "confirmedAt" TIMESTAMP(3),
    "approvedByUserId" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectedByUserId" TEXT,
    "rejectedAt" TIMESTAMP(3),
    "rejectReason" TEXT,
    "appliedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssistantDraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AssistantDraft_tenantId_status_idx" ON "AssistantDraft"("tenantId", "status");

-- CreateIndex
CREATE INDEX "AssistantDraft_tenantId_authorUserId_createdAt_idx" ON "AssistantDraft"("tenantId", "authorUserId", "createdAt");

-- CreateIndex
CREATE INDEX "AssistantDraft_expiresAt_idx" ON "AssistantDraft"("expiresAt");

-- AddForeignKey
ALTER TABLE "AssistantDraft" ADD CONSTRAINT "AssistantDraft_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistantDraft" ADD CONSTRAINT "AssistantDraft_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

