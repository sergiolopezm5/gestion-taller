import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { FormModal } from "@/shared/ui/form-modal";
import { EntityPicker } from "@/shared/ui/entity-picker";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { queryKeys } from "@/shared/api/query-keys";
import { getTenantUsersRequest } from "@/features/users/api/users-api";
import { getWorkOrdersRequestWithSearch } from "@/features/workOrders/api/work-orders-api";
import type { WorkOrderListItem } from "@/features/workOrders/model/types";
import { getWorkOrderServicesRequest } from "@/features/workOrderServices/api/work-order-services-api";
import { getErrorMessage } from "@/shared/api/http-client";
import type { TimeEntry, AdminCreateEntryPayload, UpdateEntryPayload } from "../model/types";
import { adminCreateEntryRequest, adminUpdateEntryRequest } from "../api/time-entries-api";

function toLocalDatetimeValue(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function nowLocalValue(): string {
  return toLocalDatetimeValue(new Date().toISOString());
}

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

  const [userId, setUserId] = useState<string | null>(
    editingEntry?.userId ?? null,
  );
  const [workOrderId, setWorkOrderId] = useState<string | null>(
    editingEntry?.workOrderId ?? null,
  );
  const [serviceId, setServiceId] = useState<string | null>(
    editingEntry?.workOrderServiceId ?? null,
  );
  const [startedAt, setStartedAt] = useState(
    editingEntry ? toLocalDatetimeValue(editingEntry.startedAt) : nowLocalValue(),
  );
  const [finishedAt, setFinishedAt] = useState(
    editingEntry?.finishedAt
      ? toLocalDatetimeValue(editingEntry.finishedAt)
      : "",
  );
  const [notes, setNotes] = useState(editingEntry?.notes ?? "");
  const [error, setError] = useState("");

  useEffect(() => {
    // The modal intentionally snapshots the selected entry whenever it opens.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUserId(editingEntry?.userId ?? null);
    setWorkOrderId(editingEntry?.workOrderId ?? null);
    setServiceId(editingEntry?.workOrderServiceId ?? null);
    setStartedAt(
      editingEntry ? toLocalDatetimeValue(editingEntry.startedAt) : nowLocalValue(),
    );
    setFinishedAt(
      editingEntry?.finishedAt ? toLocalDatetimeValue(editingEntry.finishedAt) : "",
    );
    setNotes(editingEntry?.notes ?? "");
    setError("");
  }, [editingEntry, open]);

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

  const createMutation = useMutation({
    mutationFn: (payload: AdminCreateEntryPayload) =>
      adminCreateEntryRequest(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["time-entries"] });
      qc.invalidateQueries({ queryKey: ["work-order-services"] });
      qc.invalidateQueries({ queryKey: ["work-order-detail"] });
      onOpenChange(false);
    },
    onError: (err) => setError(getErrorMessage(err)),
  });

  const updateMutation = useMutation({
    mutationFn: (payload: UpdateEntryPayload) =>
      adminUpdateEntryRequest(editingEntry!.id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["time-entries"] });
      qc.invalidateQueries({ queryKey: ["work-order-services"] });
      qc.invalidateQueries({ queryKey: ["work-order-detail"] });
      onOpenChange(false);
    },
    onError: (err) => setError(getErrorMessage(err)),
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (isEditing) {
      updateMutation.mutate({
        workOrderServiceId: serviceId,
        startedAt: new Date(startedAt).toISOString(),
        finishedAt: finishedAt ? new Date(finishedAt).toISOString() : null,
        notes: notes.trim() || null,
      });
      return;
    }

    if (!userId || !workOrderId || !serviceId) {
      setError("Selecciona un mecánico, una OT y un servicio");
      return;
    }
    createMutation.mutate({
      userId,
      workOrderId,
      workOrderServiceId: serviceId,
      startedAt: new Date(startedAt).toISOString(),
      finishedAt: finishedAt ? new Date(finishedAt).toISOString() : undefined,
      notes: notes.trim() || undefined,
    });
  }

  const isPending = createMutation.isPending || updateMutation.isPending;
  const workOrders = woQuery.data ?? [];

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={isEditing ? "Editar fichaje" : "Crear fichaje"}
      formId="admin-entry-form"
      submitLabel={isEditing ? "Guardar" : "Crear fichaje"}
      isSubmitting={isPending}
      errorMessage={error}
    >
      <form id="admin-entry-form" onSubmit={handleSubmit} className="space-y-4">
        {!isEditing && (
          <EntityPicker
            label="Mecánico / Usuario *"
            placeholder="Selecciona un usuario..."
            value={userId}
            items={usersQuery.data ?? []}
            getItemId={(u) => u.id}
            getItemLabel={(u) => u.displayName?.trim() || u.email}
            getItemSearchText={(u) => `${u.displayName ?? ""} ${u.email}`}
            onSelect={setUserId}
            searchPlaceholder="Buscar por nombre o email..."
          />
        )}

        {!isEditing && (
          <EntityPicker<WorkOrderListItem>
            label="Orden de trabajo *"
            placeholder="Selecciona una OT..."
            value={workOrderId}
            items={workOrders}
            getItemId={(wo) => wo.id}
            getItemLabel={(wo) =>
              `${wo.vehicle?.plate ?? "—"} · #${wo.internalNumber}`
            }
            getItemSearchText={(wo) =>
              `${wo.vehicle?.plate ?? ""} ${wo.internalNumber} ${wo.customer?.name ?? ""}`
            }
            onSelect={(id) => {
              setWorkOrderId(id);
              setServiceId(null);
            }}
            searchPlaceholder="Buscar por matrícula, nº OT o cliente..."
          />
        )}

        {workOrderId && (
          <EntityPicker
            label={isEditing ? "Servicio" : "Servicio *"}
            placeholder="Selecciona un servicio..."
            value={serviceId}
            items={servicesQuery.data ?? []}
            getItemId={(s) => s.id}
            getItemLabel={(s) => s.name}
            onSelect={setServiceId}
            clearOptionLabel={isEditing ? "Sin servicio" : undefined}
          />
        )}

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="entry-started-at">Hora inicio *</Label>
            <Input
              id="entry-started-at"
              type="datetime-local"
              value={startedAt}
              onChange={(e) => setStartedAt(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="entry-finished-at">Hora fin (opcional)</Label>
            <Input
              id="entry-finished-at"
              type="datetime-local"
              value={finishedAt}
              onChange={(e) => setFinishedAt(e.target.value)}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="entry-notes">Notas (opcional)</Label>
          <Textarea
            id="entry-notes"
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
