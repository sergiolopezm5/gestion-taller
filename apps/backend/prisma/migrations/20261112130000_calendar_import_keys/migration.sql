-- Importación de calendarios externos (iCloud / .ics): evita duplicados al repetir.
ALTER TABLE "Appointment" ADD COLUMN "importKey" TEXT;
ALTER TABLE "AgendaEvent" ADD COLUMN "importKey" TEXT;
CREATE UNIQUE INDEX "Appointment_tenantId_importKey_key" ON "Appointment"("tenantId", "importKey");
CREATE UNIQUE INDEX "AgendaEvent_tenantId_importKey_key" ON "AgendaEvent"("tenantId", "importKey");
