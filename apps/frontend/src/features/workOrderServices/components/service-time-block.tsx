import { useState } from "react";
import { useAuth } from "@/features/auth/model/auth-store";
import { ServiceTimeEntriesSection } from "@/features/timeEntries/components/service-time-entries-section";
import { StartTimerModal } from "@/features/timeEntries/components/start-timer-modal";
import type { WorkOrderService } from "@/features/workOrderServices/model/types";
import { useWorkOrderReadOnly } from "@/features/workOrders/model/work-order-read-only-context";

/** Bloque de fichajes de un servicio con el modal de «Iniciar fichaje» (ya con el servicio elegido). */
export function ServiceTimeBlock({
  workOrderId,
  service,
  title,
}: {
  workOrderId: string;
  service: WorkOrderService;
  /** Título en escritorio; en la vista plana, «Fichajes». */
  title?: string;
}) {
  const { user } = useAuth();
  const readOnly = useWorkOrderReadOnly();
  const [startOpen, setStartOpen] = useState(false);

  return (
    <>
      <ServiceTimeEntriesSection
        workOrderServiceId={service.id}
        service={service}
        title={title}
        onStartTimer={() => setStartOpen(true)}
        canStartTimer={
          !readOnly &&
          (user?.role === "MECHANIC" ||
            user?.role === "ADMIN" ||
            user?.role === "SUPERADMIN")
        }
      />
      <StartTimerModal
        open={startOpen}
        onOpenChange={setStartOpen}
        prefilledWorkOrderId={workOrderId}
        prefilledServiceId={service.id}
      />
    </>
  );
}
