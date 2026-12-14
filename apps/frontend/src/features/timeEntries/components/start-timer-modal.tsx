import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { FormModal } from "@/shared/ui/form-modal";
import { FormEntityPicker } from "@/shared/ui/form-entity-picker";
import { queryKeys } from "@/shared/api/query-keys";
import { getWorkOrdersRequestWithSearch } from "@/features/workOrders/api/work-orders-api";
import type { WorkOrderListItem } from "@/features/workOrders/model/types";
import {
  getWorkOrderCustomerName,
  getWorkOrderSearchText,
  getWorkOrderVehicleBrandModel,
  getWorkOrderVehicleLabel,
  getWorkOrderVehiclePlate,
} from "@/features/workOrders/lib/work-order-display";
import { getWorkOrderServicesRequest } from "@/features/workOrderServices/api/work-order-services-api";
import { getServiceDisplayName } from "@/features/workOrderServices/lib/service-labels";
import { Form, FormField, FormItem, FormMessage, TextFormField } from "@/components/ui/form";
import { TIME_ENTRY_LIMITS } from "../model/limits";
import {
  mapStartTimerServerPath,
  startTimerDefaults,
  startTimerFormSchema,
  type StartTimerFormValues,
} from "../model/start-timer-form-schema";
import { focusFirstError } from "@/shared/forms/focus-first-error";
import { applyServerErrors } from "@/shared/forms/server-errors";
import { formSubmitHandler } from "@/shared/forms/submit";

import { startOwnEntryRequest } from "../api/time-entries-api";
import { useMyActiveTimeEntry } from "../hooks/use-my-active-time-entry";

const FORM_ID = "start-timer-form";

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
  const [error, setError] = useState<string>();
  const form = useForm<StartTimerFormValues>({
    resolver: zodResolver(startTimerFormSchema),
    defaultValues: startTimerDefaults(prefilledWorkOrderId, prefilledServiceId),
    mode: "onTouched",
    shouldFocusError: false,
  });
  const workOrderId = useWatch({ control: form.control, name: "workOrderId" }) || null;
  const selectedServiceId = useWatch({ control: form.control, name: "serviceId" }) || null;

  function resetForm() {
    form.reset(startTimerDefaults(prefilledWorkOrderId, prefilledServiceId));
    setError(undefined);
  }

  useEffect(() => {
    // El modal sigue montado: cada apertura (o cambio de OT/servicio sugeridos) empieza limpia.
    if (open) form.reset(startTimerDefaults(prefilledWorkOrderId, prefilledServiceId));
  }, [open, prefilledWorkOrderId, prefilledServiceId, form]);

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

  const startMutation = useMutation({
    mutationFn: startOwnEntryRequest,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["time-entries"] });
      qc.invalidateQueries({ queryKey: ["work-order-services"] });
      qc.invalidateQueries({ queryKey: ["work-order-detail"] });
      onOpenChange(false);
      resetForm();
    },
  });

  const submit = formSubmitHandler(form, async (values) => {
    setError(undefined);
    try {
      await startMutation.mutateAsync({
        workOrderId: values.workOrderId,
        ...(serviceId ? { workOrderServiceId: serviceId } : {}),
        notes: values.notes.trim() || undefined,
      });
    } catch (err) {
      setError(
        applyServerErrors(form, err, (path) =>
          mapStartTimerServerPath(path, Boolean(workOrderId && servicesQuery.isSuccess && hasSeveralServices)),
        ),
      );
      void focusFirstError(document.getElementById(FORM_ID));
    }
  });

  const workOrders = (woQuery.data ?? []).filter(
    (wo) => wo.status !== "DONE" && wo.status !== "CANCELLED",
  );

  function getWoLabel(wo: WorkOrderListItem) {
    return `${getWorkOrderVehicleLabel(wo, "—")} · #${wo.internalNumber}`;
  }

  return (
    <FormModal
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) resetForm();
        onOpenChange(nextOpen);
      }}
      title={isSwitchingTimer ? "Cambiar fichaje" : "Iniciar fichaje"}
      formId={FORM_ID}
      submitLabel={isSwitchingTimer ? "Parar e iniciar" : "Iniciar"}
      isSubmitting={startMutation.isPending}
      submitDisabled={servicesQuery.isLoading}
      errorMessage={error}
      onCancel={resetForm}
    >
      <Form {...form}>
      <form id={FORM_ID} noValidate onSubmit={submit} className="space-y-4">
        <FormField
          name="workOrderId"
          render={({ field }) => (
            <FormItem>
            <FormEntityPicker<WorkOrderListItem>
              label="Orden de trabajo *"
              placeholder="Selecciona una OT..."
              value={field.value || null}
              items={workOrders}
              getItemId={(wo) => wo.id}
              getItemLabel={getWoLabel}
              getItemSearchText={getWorkOrderSearchText}
              renderItem={(wo) => (
                <div className="flex flex-col">
                  <span className="font-medium">{getWorkOrderVehiclePlate(wo) || "—"}</span>
                  <span className="text-xs text-muted-foreground">
                    {[
                      `#${wo.internalNumber}`,
                      getWorkOrderVehicleBrandModel(wo),
                      getWorkOrderCustomerName(wo),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
              )}
              onSelect={(id) => {
                field.onChange(id ?? "");
                form.setValue("serviceId", "");
              }}
              searchPlaceholder="Buscar por matrícula, nº OT o cliente..."
              disabled={Boolean(prefilledWorkOrderId)}
            />
              <FormMessage />
            </FormItem>
          )}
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
          <FormField
            name="serviceId"
            render={({ field }) => (
              <FormItem>
                <FormEntityPicker
                  label="Servicio"
                  placeholder="Selecciona un servicio..."
                  value={serviceId}
                  items={services}
                  getItemId={(s) => s.id}
                  getItemLabel={getServiceDisplayName}
                  onSelect={(id) => field.onChange(id ?? "")}
                  searchPlaceholder="Buscar servicio..."
                  disabled={Boolean(prefilledServiceId)}
                />
                <FormMessage />
              </FormItem>
            )}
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

        <TextFormField
          name="notes"
          label="Notas (opcional)"
          multiline
          rows={2}
          max={TIME_ENTRY_LIMITS.notes}
          placeholder="Observaciones..."
          inputClassName="resize-none"
          className="space-y-1.5"
        />
      </form>
      </Form>
    </FormModal>
  );
}
