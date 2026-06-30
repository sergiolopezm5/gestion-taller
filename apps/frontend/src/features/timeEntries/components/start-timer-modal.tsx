import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { FormModal } from "@/shared/ui/form-modal";
import { EntityPicker } from "@/shared/ui/entity-picker";
import { queryKeys } from "@/shared/api/query-keys";
import { getWorkOrdersRequestWithSearch } from "@/features/workOrders/api/work-orders-api";
import type { WorkOrderListItem } from "@/features/workOrders/model/types";
import { getWorkOrderServicesRequest } from "@/features/workOrderServices/api/work-order-services-api";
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
  const hasSingleService = servicesQuery.isSuccess && services.length === 1;
  const serviceId =
    selectedServiceId ?? (hasSingleService ? services[0].id : null);
  const isSwitchingTimer = Boolean(
    activeEntry &&
      serviceId &&
      activeEntry.workOrderServiceId !== serviceId,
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
    if (!serviceId) {
      setError("Selecciona un servicio");
      return;
    }
    setError("");
    startMutation.mutate({
      workOrderId,
      workOrderServiceId: serviceId,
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
      title={isSwitchingTimer ? "Cambiar ticaje" : "Iniciar ticaje"}
      formId="start-timer-form"
      submitLabel={isSwitchingTimer ? "Parar e iniciar" : "Iniciar"}
      isSubmitting={startMutation.isPending}
      submitDisabled={
        !workOrderId ||
        !serviceId ||
        servicesQuery.isLoading ||
        services.length === 0
      }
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

        {workOrderId && servicesQuery.isSuccess && services.length === 0 ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            Esta OT no tiene servicios disponibles. Añade un servicio antes de
            iniciar el ticaje.
          </div>
        ) : null}

        {workOrderId && servicesQuery.isSuccess && !hasSingleService ? (
          <EntityPicker
            label="Servicio *"
            placeholder="Selecciona un servicio..."
            value={serviceId}
            items={servicesQuery.data ?? []}
            getItemId={(s) => s.id}
            getItemLabel={(s) => s.name}
            onSelect={setSelectedServiceId}
            searchPlaceholder="Buscar servicio..."
            disabled={Boolean(prefilledServiceId)}
          />
        ) : null}

        {hasSingleService ? (
          <div className="rounded-lg border bg-muted/30 px-3 py-2">
            <p className="text-xs font-medium text-muted-foreground">
              Servicio
            </p>
            <p className="text-sm font-medium">{services[0].name}</p>
          </div>
        ) : null}

        {isSwitchingTimer ? (
          <div className="flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-950">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div className="space-y-1 text-sm">
              <p className="font-medium">Ya tienes un ticaje activo.</p>
              <p>
                Se detendrá el ticaje de “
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
