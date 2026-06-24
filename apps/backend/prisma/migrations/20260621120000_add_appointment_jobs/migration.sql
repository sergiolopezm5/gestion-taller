CREATE TABLE "AppointmentJob" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "appointmentId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "durationMinutes" INTEGER NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppointmentJob_pkey" PRIMARY KEY ("id")
);

INSERT INTO "AppointmentJob" (
    "id",
    "tenantId",
    "appointmentId",
    "name",
    "description",
    "durationMinutes",
    "position",
    "createdAt",
    "updatedAt"
)
SELECT
    'legacy-' || "id",
    "tenantId",
    "id",
    "title",
    "notes",
    GREATEST(FLOOR(EXTRACT(EPOCH FROM ("endAt" - "startAt")) / 60), 1)::INTEGER,
    0,
    "createdAt",
    "updatedAt"
FROM "Appointment"
WHERE NOT EXISTS (
    SELECT 1
    FROM "AppointmentJob"
    WHERE "AppointmentJob"."appointmentId" = "Appointment"."id"
);

CREATE INDEX "AppointmentJob_tenantId_idx" ON "AppointmentJob"("tenantId");
CREATE INDEX "AppointmentJob_tenantId_appointmentId_position_idx" ON "AppointmentJob"("tenantId", "appointmentId", "position");
CREATE INDEX "TimeEntry_tenantId_workOrderServiceId_idx" ON "TimeEntry"("tenantId", "workOrderServiceId");

ALTER TABLE "AppointmentJob" ADD CONSTRAINT "AppointmentJob_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AppointmentJob" ADD CONSTRAINT "AppointmentJob_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
