-- CreateEnum
CREATE TYPE "CalendarIntegrationProvider" AS ENUM ('ICLOUD');

-- CreateEnum
CREATE TYPE "CalendarIntegrationStatus" AS ENUM ('CONNECTED', 'ERROR', 'DISABLED');

-- CreateEnum
CREATE TYPE "AgendaEventSource" AS ENUM ('INTERNAL', 'ICLOUD');

-- CreateEnum
CREATE TYPE "AgendaEventType" AS ENUM ('WORK', 'MEDICAL', 'COURSE', 'ABSENCE', 'PERSONAL', 'OTHER');

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN "sourceCalendarEventId" TEXT;

-- CreateTable
CREATE TABLE "CalendarIntegration" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "provider" "CalendarIntegrationProvider" NOT NULL,
    "username" TEXT NOT NULL,
    "encryptedPassword" TEXT NOT NULL,
    "credentialIv" TEXT NOT NULL,
    "credentialAuthTag" TEXT NOT NULL,
    "status" "CalendarIntegrationStatus" NOT NULL DEFAULT 'CONNECTED',
    "lastSyncAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CalendarIntegration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalendarIntegrationCalendar" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "integrationId" TEXT NOT NULL,
    "remoteHref" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "color" TEXT,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "syncToken" TEXT,
    "lastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CalendarIntegrationCalendar_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgendaEvent" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "source" "AgendaEventSource" NOT NULL,
    "eventType" "AgendaEventType" NOT NULL DEFAULT 'OTHER',
    "blocksCapacity" BOOLEAN NOT NULL DEFAULT false,
    "title" TEXT NOT NULL,
    "notes" TEXT,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "allDay" BOOLEAN NOT NULL DEFAULT false,
    "color" TEXT,
    "remoteCalendarId" TEXT,
    "remoteUid" TEXT,
    "remoteHref" TEXT,
    "remoteEtag" TEXT,
    "remoteUpdatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgendaEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Appointment_tenantId_sourceCalendarEventId_idx" ON "Appointment"("tenantId", "sourceCalendarEventId");

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_sourceCalendarEventId_key" ON "Appointment"("sourceCalendarEventId");

-- CreateIndex
CREATE INDEX "CalendarIntegration_tenantId_idx" ON "CalendarIntegration"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarIntegration_tenantId_provider_key" ON "CalendarIntegration"("tenantId", "provider");

-- CreateIndex
CREATE INDEX "CalendarIntegrationCalendar_tenantId_idx" ON "CalendarIntegrationCalendar"("tenantId");

-- CreateIndex
CREATE INDEX "CalendarIntegrationCalendar_tenantId_integrationId_isEnabled_idx" ON "CalendarIntegrationCalendar"("tenantId", "integrationId", "isEnabled");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarIntegrationCalendar_tenantId_integrationId_remoteHref_key" ON "CalendarIntegrationCalendar"("tenantId", "integrationId", "remoteHref");

-- CreateIndex
CREATE INDEX "AgendaEvent_tenantId_startAt_idx" ON "AgendaEvent"("tenantId", "startAt");

-- CreateIndex
CREATE INDEX "AgendaEvent_tenantId_source_idx" ON "AgendaEvent"("tenantId", "source");

-- CreateIndex
CREATE INDEX "AgendaEvent_tenantId_eventType_idx" ON "AgendaEvent"("tenantId", "eventType");

-- CreateIndex
CREATE UNIQUE INDEX "AgendaEvent_tenantId_remoteCalendarId_remoteHref_key" ON "AgendaEvent"("tenantId", "remoteCalendarId", "remoteHref");

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_sourceCalendarEventId_fkey" FOREIGN KEY ("sourceCalendarEventId") REFERENCES "AgendaEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarIntegration" ADD CONSTRAINT "CalendarIntegration_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarIntegrationCalendar" ADD CONSTRAINT "CalendarIntegrationCalendar_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarIntegrationCalendar" ADD CONSTRAINT "CalendarIntegrationCalendar_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "CalendarIntegration"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgendaEvent" ADD CONSTRAINT "AgendaEvent_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgendaEvent" ADD CONSTRAINT "AgendaEvent_remoteCalendarId_fkey" FOREIGN KEY ("remoteCalendarId") REFERENCES "CalendarIntegrationCalendar"("id") ON DELETE CASCADE ON UPDATE CASCADE;
