import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Clock, Pencil, Square, Timer, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/model/auth-store";
import type { WorkOrderService } from "@/features/workOrderServices/model/types";
import { queryKeys } from "@/shared/api/query-keys";
import { formatDateTime, formatMinutes } from "@/shared/lib/format";
import { useIsMobile } from "@/shared/hooks/use-is-mobile";
import { AdaptiveDrawer } from "@/shared/ui/adaptive-drawer";
import { useAppAlert } from "@/shared/ui/use-app-alert";
import { getErrorMessage } from "@/shared/api/http-client";
import {
  adminDeleteEntryRequest,
  getTimeEntriesRequest,
  stopEntryRequest,
} from "../api/time-entries-api";
import type { TimeEntry } from "../model/types";
import { AdminCreateEntryDialog } from "./admin-create-entry-dialog";
import { EntryDuration } from "./entry-duration";
import { TimeEntriesTable } from "./time-entries-table";
import { RunningTimerIcon } from "./running-timer-icon";
import { useMyActiveTimeEntry } from "../hooks/use-my-active-time-entry";
import { getTimeEntryUserLabel } from "../lib/time-entry-display";
import { useWorkOrderReadOnly } from "@/features/workOrders/model/work-order-read-only-context";

const CAN_MANAGE_ROLES = [
  "RECEPTIONIST",
  "ADMINISTRATION",
  "ADMIN",
  "SUPERADMIN",
] as const;

function formatSignedMinutes(minutes: number) {
  if (minutes === 0) return "0min";
  return `${minutes > 0 ? "+" : "-"}${formatMinutes(Math.abs(minutes))}`;
}

function getDeviationTone(minutes: number) {
  if (minutes > 0) return "text-destructive";
  if (minutes < 0) return "text-success";
  return "text-muted-foreground";
}

function MetricPill({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-card px-2 py-1 text-xs text-muted-foreground ring-1 ring-border">
      <span>{label}</span>
      <strong className={className ?? "text-foreground"}>{value}</strong>
    </span>
  );
}

function DetailField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <div className="text-sm font-medium text-foreground">{children}</div>
    </div>
  );
}

export function ServiceTimeEntriesSection({
  workOrderServiceId,
  service,
  defaultOpen = false,
  onStartTimer,
  canStartTimer = true,
  title = "Fichajes del servicio",
}: {
  workOrderServiceId: string;
  service?: WorkOrderService;
  defaultOpen?: boolean;
  onStartTimer?: () => void;
  canStartTimer?: boolean;
  /** Título en escritorio (en la vista plana no hay «servicio»). */
  title?: string;
}) {
  const { user } = useAuth();
  const isMobile = useIsMobile();
  const queryClient = useQueryClient();
  const { alert, confirm } = useAppAlert();
  const { activeEntry } = useMyActiveTimeEntry();
  const readOnly = useWorkOrderReadOnly();
  const [open, setOpen] = useState(defaultOpen);
  const [selectedEntry, setSelectedEntry] = useState<TimeEntry | null>(null);
  const [editingEntry, setEditingEntry] = useState<TimeEntry | null>(null);
  const role = user?.role as string | undefined;
  const canManage =
    !readOnly &&
    CAN_MANAGE_ROLES.includes(role as (typeof CAN_MANAGE_ROLES)[number]);
  const isActiveService =
    activeEntry?.workOrderServiceId === workOrderServiceId;

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.serviceTimeEntries(workOrderServiceId),
    queryFn: () => getTimeEntriesRequest({ workOrderServiceId }),
    enabled: open,
  });

  const invalidateTimeEntries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["time-entries"] }),
      queryClient.invalidateQueries({ queryKey: ["work-order-services"] }),
      queryClient.invalidateQueries({ queryKey: ["work-order-detail"] }),
    ]);
  };

  const stopMutation = useMutation({
    mutationFn: (id: string) => stopEntryRequest(id),
    onSuccess: async () => {
      setSelectedEntry(null);
      await invalidateTimeEntries();
    },
    onError: async (error) => {
      await alert({
        tone: "danger",
        title: "No se pudo detener el fichaje",
        description: getErrorMessage(error),
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminDeleteEntryRequest(id),
    onSuccess: async () => {
      setSelectedEntry(null);
      await invalidateTimeEntries();
    },
  });

  const entries = data ?? [];
  const deviation = service ? service.workedMinutes - service.estimatedMinutes : 0;
  const metrics = service
    ? [
        { label: "Trab.", value: formatMinutes(service.workedMinutes) },
        { label: "Est.", value: formatMinutes(service.estimatedMinutes) },
        { label: "Desv.", value: formatSignedMinutes(deviation), className: getDeviationTone(deviation) },
      ]
    : [];

  async function handleStop(entry: TimeEntry) {
    const accepted = await confirm({
      tone: "warning",
      title: "Detener fichaje",
      description: "¿Confirmas que quieres detener el fichaje activo?",
      confirmAction: { label: "Detener" },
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

  return (
    <>
      <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
        <div className={cn("flex w-full items-center justify-between gap-3 bg-card p-2 text-left", open && "border-b")}>
          <div className="flex min-w-0 items-center gap-2">
            {isActiveService ? (
              <RunningTimerIcon className="h-4 w-4 shrink-0 text-primary" />
            ) : (
              <Clock className="h-4 w-4 shrink-0 text-primary" />
            )}
            <p className="truncate text-sm font-semibold text-foreground">
              <span className="md:hidden">Fichajes</span>
              <span className="hidden md:inline">{title}</span>
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <div className="hidden flex-wrap items-center gap-1.5 md:flex">
              {metrics.map((metric) => (
                <MetricPill key={metric.label} {...metric} />
              ))}
            </div>
            {!readOnly && onStartTimer && canStartTimer ? (
              <Button
                type="button"
                size="icon"
                variant={isActiveService ? "destructive" : "default"}
                className="md:w-auto md:px-3 lg:w-auto lg:px-3"
                onClick={() => {
                  if (isActiveService && activeEntry) {
                    void handleStop(activeEntry);
                    return;
                  }
                  onStartTimer();
                }}
                disabled={stopMutation.isPending}
                aria-label={
                  isActiveService ? "Detener fichaje" : "Iniciar fichaje"
                }
              >
                {isActiveService ? (
                  <RunningTimerIcon className="h-4 w-4" monochrome />
                ) : (
                  <Timer className="h-4 w-4" />
                )}
                <span className="hidden md:inline">
                  {isActiveService ? "Detener fichaje" : "Iniciar fichaje"}
                </span>
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="text-muted-foreground"
              onClick={() => setOpen((value) => !value)}
              aria-label={open ? "Contraer fichajes" : "Expandir fichajes"}
              aria-expanded={open}
            >
              {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </Button>
          </div>
        </div>

        {open ? (
          <div>
            {metrics.length > 0 ? (
              <div className="grid grid-cols-3 border-b bg-card text-center md:hidden">
                {metrics.map((metric) => (
                  <div key={metric.label} className="min-w-0 px-1 py-2">
                    <p className="text-xs font-medium text-muted-foreground">{metric.label}</p>
                    <p className={`truncate text-xs font-semibold ${metric.className ?? "text-foreground"}`}>
                      {metric.value}
                    </p>
                  </div>
                ))}
              </div>
            ) : null}

            {isLoading ? (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">Cargando fichajes...</p>
            ) : (
              <TimeEntriesTable
                entries={entries}
                showActions={canManage && !isMobile}
                variant="service"
                onEdit={canManage ? setEditingEntry : undefined}
                onSelect={isMobile ? setSelectedEntry : undefined}
                embedded
                showTotal
              />
            )}
          </div>
        ) : null}
      </div>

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
                  <Square className="h-4 w-4 fill-current text-warning" />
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
              {selectedEntry.finishedAt ? "Finalizado" : <span className="text-success">Activo</span>}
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

      <AdminCreateEntryDialog
        open={Boolean(editingEntry)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setEditingEntry(null);
        }}
        editingEntry={editingEntry}
      />
    </>
  );
}
