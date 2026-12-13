import { useState } from "react";
import type { ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Square, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/shared/ui/states";
import { queryKeys } from "@/shared/api/query-keys";
import { useAuth } from "@/features/auth/model/auth-store";
import { AdaptiveDrawer } from "@/shared/ui/adaptive-drawer";
import { useAppAlert } from "@/shared/ui/use-app-alert";
import { formatDateTime } from "@/shared/lib/format";
import {
  adminDeleteEntryRequest,
  getTimeEntriesRequest,
  stopEntryRequest,
} from "../api/time-entries-api";
import type { TimeEntry } from "../model/types";
import { TimeEntriesTable } from "./time-entries-table";
import { StartTimerModal } from "./start-timer-modal";
import { AdminCreateEntryDialog } from "./admin-create-entry-dialog";
import { EntryDuration } from "./entry-duration";
import { getTimeEntryUserLabel } from "../lib/time-entry-display";
import { useWorkOrderReadOnly } from "@/features/workOrders/model/work-order-read-only-context";

const CAN_CLOCK_IN_ROLES = ["MECHANIC", "ADMIN", "SUPERADMIN"] as const;
const CAN_MANAGE_ROLES = [
  "RECEPTIONIST",
  "ADMINISTRATION",
  "ADMIN",
  "SUPERADMIN",
] as const;

export function WorkOrderTimeEntriesTab({
  workOrderId,
}: {
  workOrderId: string;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { confirm } = useAppAlert();
  const readOnly = useWorkOrderReadOnly();
  const role = user?.role as string | undefined;
  const canClockIn =
    !readOnly &&
    CAN_CLOCK_IN_ROLES.includes(role as (typeof CAN_CLOCK_IN_ROLES)[number]);
  const canManage =
    !readOnly &&
    CAN_MANAGE_ROLES.includes(role as (typeof CAN_MANAGE_ROLES)[number]);

  const [startModalOpen, setStartModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<TimeEntry | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<TimeEntry | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.workOrderTimeEntries(workOrderId),
    queryFn: () => getTimeEntriesRequest({ workOrderId }),
  });

  const invalidateTimeEntries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.workOrderTimeEntries(workOrderId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.timeEntries() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.workOrderServices(workOrderId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.workOrderDetail(workOrderId) }),
    ]);
  };

  const stopMutation = useMutation({
    mutationFn: (id: string) => stopEntryRequest(id),
    onSuccess: async () => {
      setSelectedEntry(null);
      await invalidateTimeEntries();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminDeleteEntryRequest(id),
    onSuccess: async () => {
      setSelectedEntry(null);
      await invalidateTimeEntries();
    },
  });

  async function handleStop(entry: TimeEntry) {
    const accepted = await confirm({
      tone: "warning",
      title: "Parar fichaje",
      description: `¿Confirmas que quieres parar el fichaje de ${getTimeEntryUserLabel(entry)}?`,
      confirmAction: { label: "Parar" },
    });
    if (accepted) stopMutation.mutate(entry.id);
  }

  async function handleDelete(entry: TimeEntry) {
    const accepted = await confirm({
      tone: "danger",
      title: "Eliminar fichaje",
      description: "¿Eliminar este registro de tiempo? Esta acción no se puede deshacer.",
      confirmAction: { label: "Eliminar", variant: "destructive" },
    });
    if (accepted) deleteMutation.mutate(entry.id);
  }

  if (isLoading) return <LoadingState />;

  const entries = data ?? [];

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border bg-white p-3 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {entries.length} fichaje{entries.length !== 1 ? "s" : ""} registrado
            {entries.length !== 1 ? "s" : ""}
          </p>
          <div className="flex gap-2">
            {canManage && (
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={() => setEditingEntry({} as TimeEntry)}
              >
                <Plus className="h-3.5 w-3.5" />
                Crear fichaje
              </Button>
            )}
            {canClockIn && (
              <Button
                size="sm"
                className="gap-1.5"
                onClick={() => setStartModalOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" />
                Iniciar fichaje
              </Button>
            )}
          </div>
        </div>
      </div>

      <TimeEntriesTable
        entries={entries}
        showActions={canManage}
        showTotal
        onEdit={canManage ? (e) => setEditingEntry(e) : undefined}
        onSelect={setSelectedEntry}
      />

      <AdaptiveDrawer
        open={Boolean(selectedEntry)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setSelectedEntry(null);
        }}
        title="Detalle del fichaje"
        isDirty={false}
        initialSnap="compact"
        footer={
          selectedEntry && canManage ? (
            <div className="flex gap-2">
              {!selectedEntry.finishedAt ? (
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 flex-1 gap-2"
                  disabled={stopMutation.isPending}
                  onClick={() => handleStop(selectedEntry)}
                >
                  <Square className="h-4 w-4 fill-current text-amber-600" />
                  Parar
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                className="h-11 flex-1 gap-2"
                onClick={() => {
                  setEditingEntry(selectedEntry);
                  setSelectedEntry(null);
                }}
              >
                <Pencil className="h-4 w-4" />
                Editar
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="icon"
                className="h-11 w-11 shrink-0"
                disabled={deleteMutation.isPending}
                onClick={() => handleDelete(selectedEntry)}
                aria-label="Eliminar fichaje"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ) : undefined
        }
      >
        {selectedEntry ? (
          <div className="grid grid-cols-2 gap-4">
            <DetailField label="Mecánico">{getTimeEntryUserLabel(selectedEntry)}</DetailField>
            <DetailField label="Estado">
              {selectedEntry.finishedAt ? "Finalizado" : <span className="text-emerald-700">Activo</span>}
            </DetailField>
            <DetailField label="Inicio">{formatDateTime(selectedEntry.startedAt)}</DetailField>
            <DetailField label="Fin">
              {selectedEntry.finishedAt ? formatDateTime(selectedEntry.finishedAt) : "—"}
            </DetailField>
            <DetailField label="Duración">
              <EntryDuration startedAt={selectedEntry.startedAt} finishedAt={selectedEntry.finishedAt} />
            </DetailField>
            <DetailField label="Servicio">{selectedEntry.workOrderService?.name ?? "—"}</DetailField>
            <div className="col-span-2">
              <DetailField label="Notas">{selectedEntry.notes || "—"}</DetailField>
            </div>
          </div>
        ) : null}
      </AdaptiveDrawer>

      <StartTimerModal
        open={startModalOpen}
        onOpenChange={setStartModalOpen}
        prefilledWorkOrderId={workOrderId}
      />

      <AdminCreateEntryDialog
        open={Boolean(editingEntry)}
        onOpenChange={(v) => {
          if (!v) setEditingEntry(null);
        }}
        editingEntry={editingEntry?.id ? editingEntry : null}
      />
    </section>
  );
}

function DetailField({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <div className="text-sm font-medium text-foreground">{children}</div>
    </div>
  );
}
