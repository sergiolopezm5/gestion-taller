import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { FormModal } from "@/shared/ui/form-modal";
import { EntityPicker } from "@/shared/ui/entity-picker";
import { queryKeys } from "@/shared/api/query-keys";
import { getWorkOrdersRequestWithSearch } from "@/features/workOrders/api/work-orders-api";
import type { WorkOrderListItem } from "@/features/workOrders/model/types";
import { getWorkOrderServicesRequest } from "@/features/workOrderServices/api/work-order-services-api";
import { getServiceDisplayName } from "@/features/workOrderServices/lib/service-labels";
import { getErrorMessage } from "@/shared/api/http-client";

import { startOwnEntryRequest } from "../api/time-entries-api";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useMyActiveTimeEntry } from "../hooks/use-my-active-time-entry";

export function StartTimerModal({
  open,
  onOpenChange,
  prefilledWorkOrderId,
  prefilledServiceId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prefilledWorkOrderId?: string;
  prefilledServiceId?: string;
}) {
  const qc = useQueryClient();
  const { activeEntry } = useMyActiveTimeEntry();
  const [workOrderId, setWorkOrderId] = useState<string | null>(
    prefilledWorkOrderId ?? null,
  );
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(
    prefilledServiceId ?? null,
  );
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  const woQuery = useQuery({
    queryKey: queryKeys.workOrders(),
    queryFn: () => getWorkOrdersRequestWithSearch(),
  });

  const servicesQuery = useQuery({
    queryKey: queryKeys.workOrderServices(workOrderId ?? ""),
    queryFn: () => getWorkOrderServicesRequest(workOrderId!),
    enabled: Boolean(workOrderId),
  });

  const services = servicesQuery.data ?? [];
  // Con varios servicios se propone el principal; con uno solo no hay nada que elegir. Sin servicios
  // (OT antigua) el fichaje se envía sin `workOrderServiceId`.
  const hasSeveralServices = services.length >= 2;
  const defaultService = services.find((s) => s.isDefault) ?? services[0] ?? null;
  const serviceId = selectedServiceId ?? defaultService?.id ?? null;
  const isSwitchingTimer = Boolean(
    activeEntry && (!serviceId || activeEntry.workOrderServiceId !== serviceId),
  );

  function resetForm() {
    setWorkOrderId(prefilledWorkOrderId ?? null);
    setSelectedServiceId(prefilledServiceId ?? null);
    setNotes("");
    setError("");
  }

  const startMutation = useMutation({
    mutationFn: startOwnEntryRequest,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["time-entries"] });
      qc.invalidateQueries({ queryKey: ["work-order-services"] });
      qc.invalidateQueries({ queryKey: ["work-order-detail"] });
      onOpenChange(false);
      resetForm();
    },
    onError: (err) => setError(getErrorMessage(err)),
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!workOrderId) {
      setError("Selecciona una orden de trabajo");
      return;
    }
    setError("");
    startMutation.mutate({
      workOrderId,
      ...(serviceId ? { workOrderServiceId: serviceId } : {}),
      notes: notes.trim() || undefined,
    });
  }

  const workOrders = (woQuery.data ?? []).filter(
    (wo) => wo.status !== "DONE" && wo.status !== "CANCELLED",
  );

  function getWoLabel(wo: WorkOrderListItem) {
    const plate = wo.vehicle?.plate ?? "—";
    return `${plate} · #${wo.internalNumber}`;
  }

  return (
    <FormModal
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) resetForm();
        onOpenChange(nextOpen);
      }}
      title={isSwitchingTimer ? "Cambiar fichaje" : "Iniciar fichaje"}
      formId="start-timer-form"
      submitLabel={isSwitchingTimer ? "Parar e iniciar" : "Iniciar"}
      isSubmitting={startMutation.isPending}
      submitDisabled={!workOrderId || servicesQuery.isLoading}
      errorMessage={error}
      onCancel={resetForm}
    >
      <form
        id="start-timer-form"
        onSubmit={handleSubmit}
        className="space-y-4"
      >
        <EntityPicker<WorkOrderListItem>
          label="Orden de trabajo *"
          placeholder="Selecciona una OT..."
          value={workOrderId}
          items={workOrders}
          getItemId={(wo) => wo.id}
          getItemLabel={getWoLabel}
          getItemSearchText={(wo) =>
            `${wo.vehicle?.plate ?? ""} ${wo.internalNumber} ${wo.customer?.name ?? ""}`
          }
          renderItem={(wo) => (
            <div className="flex flex-col">
              <span className="font-medium">{wo.vehicle?.plate ?? "—"}</span>
              <span className="text-xs text-muted-foreground">
                #{wo.internalNumber}
                {wo.customer?.name ? ` · ${wo.customer.name}` : ""}
              </span>
            </div>
          )}
          onSelect={(id) => {
            setWorkOrderId(id);
            setSelectedServiceId(null);
          }}
          searchPlaceholder="Buscar por matrícula, nº OT o cliente..."
          disabled={Boolean(prefilledWorkOrderId)}
        />

        {workOrderId && servicesQuery.isLoading ? (
          <p className="text-sm text-muted-foreground" aria-live="polite">
            Cargando servicios...
          </p>
        ) : null}

        {workOrderId && servicesQuery.isError ? (
          <p className="text-sm text-destructive" role="alert">
            No se pudieron cargar los servicios de la OT.
          </p>
        ) : null}

        {workOrderId && servicesQuery.isSuccess && hasSeveralServices ? (
          <EntityPicker
            label="Servicio"
            placeholder="Selecciona un servicio..."
            value={serviceId}
            items={services}
            getItemId={(s) => s.id}
            getItemLabel={getServiceDisplayName}
            onSelect={setSelectedServiceId}
            searchPlaceholder="Buscar servicio..."
            disabled={Boolean(prefilledServiceId)}
          />
        ) : null}

        {isSwitchingTimer ? (
          <div className="flex gap-3 rounded-lg border border-warning/30 bg-warning/10 p-3 text-foreground">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <div className="space-y-1 text-sm">
              <p className="font-medium">Ya tienes un fichaje activo.</p>
              <p>
                Se detendrá el fichaje de “
                {activeEntry?.workOrderService?.name ?? "servicio actual"}” y
                comenzará uno nuevo en el servicio seleccionado.
              </p>
            </div>
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="start-timer-notes">Notas (opcional)</Label>
          <Textarea
            id="start-timer-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Observaciones..."
            rows={2}
            className="resize-none"
          />
        </div>
      </form>
    </FormModal>
  );
}
