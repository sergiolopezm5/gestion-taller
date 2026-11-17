-- Visita en la que está planificado cada trabajo de una cita o servicio de una OT.
-- Sin enlace, el trabajo lo cubre la visita "general" de su cita u orden (todas las visitas actuales).
ALTER TABLE "AppointmentJob" ADD COLUMN "workSlotId" TEXT;
ALTER TABLE "WorkOrderService" ADD COLUMN "workSlotId" TEXT;

CREATE INDEX "AppointmentJob_workSlotId_idx" ON "AppointmentJob"("workSlotId");
CREATE INDEX "WorkOrderService_workSlotId_idx" ON "WorkOrderService"("workSlotId");

ALTER TABLE "AppointmentJob" ADD CONSTRAINT "AppointmentJob_workSlotId_fkey" FOREIGN KEY ("workSlotId") REFERENCES "WorkSlot"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WorkOrderService" ADD CONSTRAINT "WorkOrderService_workSlotId_fkey" FOREIGN KEY ("workSlotId") REFERENCES "WorkSlot"("id") ON DELETE SET NULL ON UPDATE CASCADE;
