import { useEffect, useMemo, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { FormModal } from "@/shared/ui/form-modal";
import { FormEntityPicker } from "@/shared/ui/form-entity-picker";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, TextFormField } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { queryKeys } from "@/shared/api/query-keys";
import { getTenantUsersRequest } from "@/features/users/api/users-api";
import { getWorkOrdersRequestWithSearch } from "@/features/workOrders/api/work-orders-api";
import type { WorkOrderListItem } from "@/features/workOrders/model/types";
import { getWorkOrderSearchText, getWorkOrderVehicleLabel } from "@/features/workOrders/lib/work-order-display";
import { getWorkOrderServicesRequest } from "@/features/workOrderServices/api/work-order-services-api";
import { focusFirstError } from "@/shared/forms/focus-first-error";
import { applyServerErrors } from "@/shared/forms/server-errors";
import { formSubmitHandler } from "@/shared/forms/submit";
import { TIME_ENTRY_LIMITS } from "../model/limits";
import {
  adminCreatePayload,
  adminEntryDefaults,
  adminEntryFormSchema,
  adminUpdatePayload,
  mapAdminEntryServerPath,
  type AdminEntryFormValues,
} from "../model/admin-entry-form-schema";
import type { TimeEntry, AdminCreateEntryPayload, UpdateEntryPayload } from "../model/types";
import { adminCreateEntryRequest, adminUpdateEntryRequest } from "../api/time-entries-api";

const FORM_ID = "admin-entry-form";

export function AdminCreateEntryDialog({
  open,
  onOpenChange,
  editingEntry,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingEntry?: TimeEntry | null;
}) {
  const isEditing = Boolean(editingEntry);
  const qc = useQueryClient();

  const [error, setError] = useState<string>();
  const schema = useMemo(() => adminEntryFormSchema(isEditing), [isEditing]);
  const form = useForm<AdminEntryFormValues>({
    resolver: zodResolver(schema),
    defaultValues: adminEntryDefaults(editingEntry),
    mode: "onTouched",
    shouldFocusError: false,
  });
  const workOrderId = useWatch({ control: form.control, name: "workOrderId" }) || null;

  useEffect(() => {
    // El modal sigue montado: cada apertura toma una copia del fichaje elegido.
    form.reset(adminEntryDefaults(editingEntry));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setError(undefined);
  }, [editingEntry, open, form]);

  const usersQuery = useQuery({
    queryKey: queryKeys.tenantUsers,
    queryFn: getTenantUsersRequest,
  });

  const woQuery = useQuery({
    queryKey: queryKeys.workOrders(),
    queryFn: () => getWorkOrdersRequestWithSearch(),
  });

  const servicesQuery = useQuery({
    queryKey: queryKeys.workOrderServices(workOrderId ?? ""),
    queryFn: () => getWorkOrderServicesRequest(workOrderId!),
    enabled: Boolean(workOrderId),
  });

  const onSaved = () => {
    qc.invalidateQueries({ queryKey: ["time-entries"] });
    qc.invalidateQueries({ queryKey: ["work-order-services"] });
    qc.invalidateQueries({ queryKey: ["work-order-detail"] });
    onOpenChange(false);
  };

  const createMutation = useMutation({
    mutationFn: (payload: AdminCreateEntryPayload) => adminCreateEntryRequest(payload),
    onSuccess: onSaved,
  });

  const updateMutation = useMutation({
    mutationFn: (payload: UpdateEntryPayload) => adminUpdateEntryRequest(editingEntry!.id, payload),
    onSuccess: onSaved,
  });

  const submit = formSubmitHandler(form, async (values) => {
    setError(undefined);
    try {
      if (isEditing) await updateMutation.mutateAsync(adminUpdatePayload(values));
      else await createMutation.mutateAsync(adminCreatePayload(values));
    } catch (err) {
      setError(applyServerErrors(form, err, mapAdminEntryServerPath));
      void focusFirstError(document.getElementById(FORM_ID));
    }
  });

  /** Con el fin ya tocado, cambiar el inicio lo revalida (depende de él). */
  function revalidateFinish() {
    // `getFieldState` sin estado lee el valor vivo: `formState.touchedFields` es una copia de React y llega vacía aquí.
    const finish = form.getFieldState("finishedAt");
    if (form.formState.isSubmitted || finish.isTouched || finish.error) void form.trigger("finishedAt");
  }

  const isPending = createMutation.isPending || updateMutation.isPending;
  const workOrders = woQuery.data ?? [];

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={isEditing ? "Editar fichaje" : "Crear fichaje"}
      formId={FORM_ID}
      submitLabel={isEditing ? "Guardar" : "Crear fichaje"}
      isSubmitting={isPending}
      errorMessage={error}
    >
      <Form {...form}>
        <form id={FORM_ID} noValidate onSubmit={submit} className="space-y-4">
          {!isEditing && (
            <FormField
              name="userId"
              render={({ field }) => (
                <FormItem>
                  <FormEntityPicker
                    label="Mecánico / Usuario *"
                    placeholder="Selecciona un usuario..."
                    value={field.value || null}
                    items={usersQuery.data ?? []}
                    getItemId={(u) => u.id}
                    getItemLabel={(u) => u.displayName?.trim() || u.email}
                    getItemSearchText={(u) => `${u.displayName ?? ""} ${u.email}`}
                    onSelect={(id) => field.onChange(id ?? "")}
                    searchPlaceholder="Buscar por nombre o email..."
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
          )}

          {!isEditing && (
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
                    getItemLabel={(wo) => `${getWorkOrderVehicleLabel(wo, "—")} · #${wo.internalNumber}`}
                    getItemSearchText={getWorkOrderSearchText}
                    onSelect={(id) => {
                      field.onChange(id ?? "");
                      form.setValue("serviceId", "");
                    }}
                    searchPlaceholder="Buscar por matrícula, nº OT o cliente..."
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
          )}

          {workOrderId && (
            <FormField
              name="serviceId"
              render={({ field }) => (
                <FormItem>
                  <FormEntityPicker
                    label={isEditing ? "Servicio" : "Servicio *"}
                    placeholder="Selecciona un servicio..."
                    value={field.value || null}
                    items={servicesQuery.data ?? []}
                    getItemId={(s) => s.id}
                    getItemLabel={(s) => s.name}
                    onSelect={(id) => field.onChange(id ?? "")}
                    clearOptionLabel={isEditing ? "Sin servicio" : undefined}
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
          )}

          <div className="grid grid-cols-2 gap-3">
            <FormField
              name="startedAt"
              render={({ field }) => (
                <FormItem className="space-y-1.5">
                  <FormLabel required>Hora inicio</FormLabel>
                  <FormControl>
                    <Input
                      name={field.name}
                      ref={field.ref}
                      type="datetime-local"
                      value={field.value}
                      onChange={(e) => {
                        field.onChange(e.target.value);
                        revalidateFinish();
                      }}
                      onBlur={field.onBlur}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <TextFormField name="finishedAt" label="Hora fin (opcional)" type="datetime-local" className="space-y-1.5" />
          </div>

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
