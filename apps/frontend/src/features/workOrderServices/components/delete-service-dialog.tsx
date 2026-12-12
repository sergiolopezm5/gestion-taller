import { useState } from "react";
import { GENERAL_LABEL, PRIMARY_SERVICE_LABEL, getServiceDisplayName } from "@/features/workOrderServices/lib/service-labels";
import type { MoveLinesTo } from "@/features/workOrderServices/api/work-order-services-api";
import type { WorkOrderService } from "@/features/workOrderServices/model/types";
import { FormModal } from "@/shared/ui/form-modal";

const DESTINATIONS: Array<{ value: MoveLinesTo; label: string; hint: string }> = [
  {
    value: "default",
    label: PRIMARY_SERVICE_LABEL,
    hint: "La M.O. y el material pasan al servicio principal.",
  },
  {
    value: "general",
    label: GENERAL_LABEL,
    hint: "La M.O. y el material pasan a las líneas generales de la OT.",
  },
];

/**
 * Eliminar un servicio: sus líneas no se pierden. Con 3 o más servicios se elige el destino
 * (principal o General); con 2 siempre van al principal. Los fichajes pasan siempre al principal.
 */
export function DeleteServiceDialog({
  service,
  serviceCount,
  isSubmitting,
  errorMessage,
  onClose,
  onConfirm,
}: {
  service: WorkOrderService | null;
  serviceCount: number;
  isSubmitting: boolean;
  errorMessage?: string;
  onClose: () => void;
  onConfirm: (service: WorkOrderService, moveLinesTo: MoveLinesTo) => void;
}) {
  const [destination, setDestination] = useState<MoveLinesTo>("default");

  const [lastService, setLastService] = useState(service);
  if (service !== lastService) {
    setLastService(service);
    if (service) setDestination("default");
  }

  const canChoose = serviceCount >= 3;

  return (
    <FormModal
      open={Boolean(service)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Eliminar servicio"
      formId="delete-service-form"
      submitLabel="Eliminar servicio"
      isSubmitting={isSubmitting}
      errorMessage={errorMessage}
      isDirty={false}
    >
      <form
        id="delete-service-form"
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (service) onConfirm(service, canChoose ? destination : "default");
        }}
      >
        <p className="text-sm text-foreground">
          Se eliminará «{service ? getServiceDisplayName(service) : ""}». Su M.O. y su material no se
          pierden.
        </p>
        {canChoose ? (
          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-medium text-foreground">¿Adónde van las líneas?</legend>
            {DESTINATIONS.map((option) => (
              <label
                key={option.value}
                className="flex min-h-11 cursor-pointer items-start gap-3 rounded-control border bg-card px-3 py-2 has-[:checked]:border-primary has-[:checked]:bg-primary/5"
              >
                <input
                  type="radio"
                  name="move-lines-to"
                  value={option.value}
                  checked={destination === option.value}
                  onChange={() => setDestination(option.value)}
                  className="mt-1 h-4 w-4 accent-primary"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-foreground">{option.label}</span>
                  <span className="block text-xs text-muted-foreground">{option.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
        ) : (
          <p className="text-sm text-muted-foreground">
            Las líneas pasan al servicio principal.
          </p>
        )}
        <p className="text-xs text-muted-foreground">Los fichajes del servicio pasan al servicio principal.</p>
      </form>
    </FormModal>
  );
}
