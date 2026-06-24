import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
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
  const [workOrderId, setWorkOrderId] = useState<string | null>(
    prefilledWorkOrderId ?? null,
  );
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setWorkOrderId(prefilledWorkOrderId ?? null);
  }, [prefilledWorkOrderId]);

  useEffect(() => {
    setServiceId(prefilledServiceId ?? null);
  }, [prefilledServiceId]);

  const woQuery = useQuery({
    queryKey: queryKeys.workOrders(),
    queryFn: () => getWorkOrdersRequestWithSearch(),
  });

  const servicesQuery = useQuery({
    queryKey: queryKeys.workOrderServices(workOrderId ?? ""),
    queryFn: () => getWorkOrderServicesRequest(workOrderId!),
    enabled: Boolean(workOrderId),
  });

  const startMutation = useMutation({
    mutationFn: startOwnEntryRequest,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["time-entries"] });
      qc.invalidateQueries({ queryKey: ["work-order-services"] });
      qc.invalidateQueries({ queryKey: ["work-order-detail"] });
      onOpenChange(false);
      setWorkOrderId(prefilledWorkOrderId ?? null);
      setServiceId(prefilledServiceId ?? null);
      setNotes("");
      setError("");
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
      onOpenChange={onOpenChange}
      title="Iniciar ticaje"
      formId="start-timer-form"
      submitLabel="Iniciar"
      isSubmitting={startMutation.isPending}
      submitDisabled={!workOrderId}
      errorMessage={error}
      onCancel={() => {
        setWorkOrderId(prefilledWorkOrderId ?? null);
        setServiceId(prefilledServiceId ?? null);
        setNotes("");
        setError("");
      }}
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
            setServiceId(null);
          }}
          searchPlaceholder="Buscar por matrícula, nº OT o cliente..."
          disabled={Boolean(prefilledWorkOrderId)}
        />

        {workOrderId && (
          <EntityPicker
            label="Servicio *"
            placeholder="Selecciona un servicio..."
            value={serviceId}
            items={servicesQuery.data ?? []}
            getItemId={(s) => s.id}
            getItemLabel={(s) => s.name}
            onSelect={setServiceId}
            searchPlaceholder="Buscar servicio..."
            disabled={Boolean(prefilledServiceId)}
          />
        )}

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
