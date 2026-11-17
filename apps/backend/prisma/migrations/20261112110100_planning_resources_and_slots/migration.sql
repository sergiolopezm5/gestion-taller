-- ===== Capacidad: ajustes del taller =====
ALTER TABLE "TenantSettings"
  ADD COLUMN "weeklySchedule" JSONB,
  ADD COLUMN "parallelCapacity" INTEGER NOT NULL DEFAULT 2,
  ADD COLUMN "autoPlanEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "boardHideClosedAfterDays" INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN "tvShowCustomerName" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "tvRotationSeconds" INTEGER NOT NULL DEFAULT 15;

-- Horario semanal inicial: lunes a viernes con la jornada configurada hasta ahora.
UPDATE "TenantSettings"
SET "weeklySchedule" = jsonb_build_object(
  '1', jsonb_build_array(jsonb_build_object('start', "workdayStartTime", 'end', "workdayEndTime")),
  '2', jsonb_build_array(jsonb_build_object('start', "workdayStartTime", 'end', "workdayEndTime")),
  '3', jsonb_build_array(jsonb_build_object('start', "workdayStartTime", 'end', "workdayEndTime")),
  '4', jsonb_build_array(jsonb_build_object('start', "workdayStartTime", 'end', "workdayEndTime")),
  '5', jsonb_build_array(jsonb_build_object('start', "workdayStartTime", 'end', "workdayEndTime")),
  '6', '[]'::jsonb,
  '7', '[]'::jsonb
)
WHERE "weeklySchedule" IS NULL;

-- ===== Mecánicos =====
ALTER TABLE "User"
  ADD COLUMN "isSchedulable" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "calendarColor" TEXT,
  ADD COLUMN "productivityPercent" INTEGER NOT NULL DEFAULT 100,
  ADD COLUMN "weeklySchedule" JSONB;
UPDATE "User" SET "isSchedulable" = true WHERE "role" = 'MECHANIC';

-- ===== Elevadores / puestos =====
CREATE TABLE "Bay" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "BayType" NOT NULL DEFAULT 'LIFT',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Bay_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Bay_tenantId_isActive_position_idx" ON "Bay"("tenantId", "isActive", "position");
CREATE UNIQUE INDEX "Bay_tenantId_name_key" ON "Bay"("tenantId", "name");
ALTER TABLE "Bay" ADD CONSTRAINT "Bay_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ===== Ausencias por mecánico / elevador fuera de servicio =====
ALTER TABLE "AgendaEvent" ADD COLUMN "userId" TEXT, ADD COLUMN "bayId" TEXT;
CREATE INDEX "AgendaEvent_tenantId_userId_startAt_idx" ON "AgendaEvent"("tenantId", "userId", "startAt");
ALTER TABLE "AgendaEvent" ADD CONSTRAINT "AgendaEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AgendaEvent" ADD CONSTRAINT "AgendaEvent_bayId_fkey" FOREIGN KEY ("bayId") REFERENCES "Bay"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ===== Slots de trabajo =====
CREATE TABLE "WorkSlot" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "appointmentId" TEXT,
    "workOrderId" TEXT,
    "label" TEXT NOT NULL,
    "startAt" TIMESTAMP(3),
    "endAt" TIMESTAMP(3),
    "durationMinutes" INTEGER NOT NULL,
    "mechanicId" TEXT,
    "bayId" TEXT,
    "requiresBay" BOOLEAN NOT NULL DEFAULT false,
    "status" "WorkSlotStatus" NOT NULL DEFAULT 'PLANNED',
    "isPinned" BOOLEAN NOT NULL DEFAULT false,
    "waitingReason" "WorkSlotWaitingReason",
    "notes" TEXT,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "WorkSlot_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "WorkSlot_tenantId_startAt_idx" ON "WorkSlot"("tenantId", "startAt");
CREATE INDEX "WorkSlot_tenantId_mechanicId_startAt_idx" ON "WorkSlot"("tenantId", "mechanicId", "startAt");
CREATE INDEX "WorkSlot_tenantId_bayId_startAt_idx" ON "WorkSlot"("tenantId", "bayId", "startAt");
CREATE INDEX "WorkSlot_tenantId_workOrderId_idx" ON "WorkSlot"("tenantId", "workOrderId");
CREATE INDEX "WorkSlot_tenantId_appointmentId_idx" ON "WorkSlot"("tenantId", "appointmentId");
CREATE INDEX "WorkSlot_tenantId_status_idx" ON "WorkSlot"("tenantId", "status");
ALTER TABLE "WorkSlot" ADD CONSTRAINT "WorkSlot_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WorkSlot" ADD CONSTRAINT "WorkSlot_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkSlot" ADD CONSTRAINT "WorkSlot_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkSlot" ADD CONSTRAINT "WorkSlot_mechanicId_fkey" FOREIGN KEY ("mechanicId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WorkSlot" ADD CONSTRAINT "WorkSlot_bayId_fkey" FOREIGN KEY ("bayId") REFERENCES "Bay"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WorkSlot" ADD CONSTRAINT "WorkSlot_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "TimeEntry" ADD COLUMN "workSlotId" TEXT;
CREATE INDEX "TimeEntry_tenantId_workSlotId_idx" ON "TimeEntry"("tenantId", "workSlotId");
ALTER TABLE "TimeEntry" ADD CONSTRAINT "TimeEntry_workSlotId_fkey" FOREIGN KEY ("workSlotId") REFERENCES "WorkSlot"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Cada cita existente pasa a tener su slot principal (la capacidad se calcula sobre los slots).
INSERT INTO "WorkSlot" ("id", "tenantId", "appointmentId", "workOrderId", "label", "startAt", "endAt", "durationMinutes", "status", "createdByUserId", "createdAt", "updatedAt")
SELECT
  'slot_' || a."id",
  a."tenantId",
  a."id",
  a."workOrderId",
  a."title",
  a."startAt",
  a."endAt",
  GREATEST(1, CEIL(EXTRACT(EPOCH FROM (a."endAt" - a."startAt")) / 60))::int,
  CASE
    WHEN a."status" IN ('CANCELLED', 'NO_SHOW') THEN 'CANCELLED'::"WorkSlotStatus"
    WHEN a."status" = 'COMPLETED' OR a."endAt" < now() THEN 'DONE'::"WorkSlotStatus"
    ELSE 'PLANNED'::"WorkSlotStatus"
  END,
  a."createdByUserId",
  a."createdAt",
  CURRENT_TIMESTAMP
FROM "Appointment" a;

-- ===== Citas: el recurso único de capacidad deja de ser obligatorio =====
ALTER TABLE "Appointment" DROP CONSTRAINT "Appointment_resourceId_fkey";
ALTER TABLE "Appointment" ALTER COLUMN "resourceId" DROP NOT NULL;
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "ScheduleResource"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Los slots de capacidad pregenerados se sustituyen por el horario semanal.
DROP TABLE "ScheduleSlot";

-- ===== Compras: fecha prevista de llegada =====
ALTER TABLE "PurchaseOrder" ADD COLUMN "expectedAt" TIMESTAMP(3);
