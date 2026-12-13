import { useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  RotateCcw,
  Share2,
  Trash2,
  Pencil,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/model/auth-store";
import { getErrorMessage } from "@/shared/api/http-client";
import { queryKeys } from "@/shared/api/query-keys";
import { formatDateTime } from "@/shared/lib/format";
import { AdaptiveDrawer } from "@/shared/ui/adaptive-drawer";
import { useAppAlert } from "@/shared/ui/use-app-alert";
import { PageSurface } from "@/shared/ui/page-surface";
import {
  adminDeleteEntryRequest,
  getTimeEntryHistoryReportRequest,
  getTimeEntryHistoryRequest,
} from "../api/time-entries-api";
import { formatElapsedSeconds } from "../hooks/use-live-duration";
import {
  getTimeEntryUserLabel,
  getTimeEntryWorkOrderLabel,
} from "../lib/time-entry-display";
import type {
  HistoryTimeEntry,
  TimeEntry,
  TimeEntryHistoryParams,
} from "../model/types";
import { EntryDuration } from "./entry-duration";
import {
  HistoryFilterChip,
  type HistoryFilterOption,
} from "./history-filter-chip";
import { TimeEntriesTable } from "./time-entries-table";

const MANAGEMENT_ROLES = [
  "RECEPTIONIST",
  "ADMINISTRATION",
  "ADMIN",
  "SUPERADMIN",
] as const;

export function TimeEntryHistory({
  onEdit,
}: {
  onEdit?: (entry: TimeEntry) => void;
}) {
  const { user } = useAuth();
  const { alert, confirm } = useAppAlert();
  const queryClient = useQueryClient();
  const today = toDateInputValue(new Date());
  const [selectedDate, setSelectedDate] = useState(today);
  const [workOrderId, setWorkOrderId] = useState<string | null>(null);
  const [mechanicId, setMechanicId] = useState("");
  const [groupByMechanic, setGroupByMechanic] = useState(false);
  const [selectedEntry, setSelectedEntry] = useState<HistoryTimeEntry | null>(
    null,
  );
  const pendingReportWindowRef = useRef<Window | null>(null);
  const canManage = MANAGEMENT_ROLES.includes(
    user?.role as (typeof MANAGEMENT_ROLES)[number],
  );

  const range = useMemo(() => getDayRange(selectedDate), [selectedDate]);
  const historyParams: TimeEntryHistoryParams = {
    ...range,
    date: selectedDate,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    ...(workOrderId ? { workOrderId } : {}),
    ...(canManage && mechanicId ? { userId: mechanicId } : {}),
  };

  const historyQuery = useQuery({
    queryKey: queryKeys.timeEntryHistory(historyParams),
    queryFn: () => getTimeEntryHistoryRequest(historyParams),
    placeholderData: (previousData) =>
      previousData?.from === range.from && previousData.to === range.to
        ? previousData
        : undefined,
    refetchInterval: selectedDate === today ? 30_000 : false,
  });

  const workOrderOptions = useMemo<HistoryFilterOption[]>(
    () =>
      (historyQuery.data?.availableWorkOrders ?? []).map((workOrder) => ({
        id: workOrder.workOrderId,
        label: `#${workOrder.internalNumber} · ${workOrder.vehicleLabel}`,
        searchText: `${workOrder.internalNumber} ${workOrder.vehicleLabel}`,
      })),
    [historyQuery.data?.availableWorkOrders],
  );
  const mechanicOptions = useMemo<HistoryFilterOption[]>(
    () =>
      (historyQuery.data?.mechanics ?? []).map((mechanic) => ({
        id: mechanic.id,
        label: mechanic.displayName?.trim() || mechanic.email,
        searchText: `${mechanic.displayName ?? ""} ${mechanic.email}`,
      })),
    [historyQuery.data?.mechanics],
  );
  const entries = useMemo(
    () => historyQuery.data?.entries ?? [],
    [historyQuery.data?.entries],
  );
  const groupedEntries = useMemo(
    () => groupEntriesByMechanic(entries),
    [entries],
  );

  const deleteMutation = useMutation({
    mutationFn: adminDeleteEntryRequest,
    onSuccess: async () => {
      setSelectedEntry(null);
      await queryClient.invalidateQueries({ queryKey: ["time-entries"] });
    },
    onError: async (error) => {
      await alert({
        tone: "danger",
        title: "No se pudo eliminar el fichaje",
        description: getErrorMessage(error),
      });
    },
  });

  const reportMutation = useMutation({
    mutationFn: () => getTimeEntryHistoryReportRequest(historyParams),
    onSuccess: async (blob) => {
      const fileName = `fichajes-${selectedDate}.pdf`;
      const reportWindow = pendingReportWindowRef.current;
      pendingReportWindowRef.current = null;

      if (reportWindow && !reportWindow.closed) {
        const reportUrl = URL.createObjectURL(blob);
        reportWindow.location.replace(reportUrl);
        window.setTimeout(() => URL.revokeObjectURL(reportUrl), 60_000);
        return;
      }

      const file = new File([blob], fileName, { type: "application/pdf" });
      const shareData = { files: [file], title: `Fichajes ${selectedDate}` };

      try {
        if (navigator.share && navigator.canShare?.(shareData)) {
          await navigator.share(shareData);
          return;
        }
        downloadBlob(blob, fileName);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError")
          return;
        await alert({
          tone: "danger",
          title: "No se pudo compartir el reporte",
          description: getErrorMessage(error),
        });
      }
    },
    onError: async (error) => {
      pendingReportWindowRef.current?.close();
      pendingReportWindowRef.current = null;
      await alert({
        tone: "danger",
        title: "No se pudo generar el reporte",
        description: getErrorMessage(error),
      });
    },
  });

  async function handleDelete(entry: HistoryTimeEntry) {
    const accepted = await confirm({
      tone: "danger",
      title: "Eliminar fichaje",
      description:
        "¿Eliminar este registro de tiempo? Esta acción no se puede deshacer.",
      confirmAction: { label: "Eliminar", variant: "destructive" },
    });
    if (accepted) deleteMutation.mutate(entry.id);
  }

  function resetFilters() {
    setSelectedDate(today);
    setWorkOrderId(null);
    setMechanicId("");
    setGroupByMechanic(false);
  }

  function changeDate(date: string) {
    setSelectedDate(date || today);
    setWorkOrderId(null);
  }

  function handleReport() {
    if (window.matchMedia("(max-width: 767px)").matches) {
      const reportWindow = window.open("about:blank", "_blank");
      if (reportWindow) {
        reportWindow.opener = null;
        reportWindow.document.title = "Generando reporte";
        reportWindow.document.body.textContent = "Generando reporte…";
        reportWindow.document.body.style.cssText =
          "margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;color:#64748b";
        pendingReportWindowRef.current = reportWindow;
      }
    }

    reportMutation.mutate();
  }

  const hasCustomFilters =
    selectedDate !== today ||
    Boolean(workOrderId || mechanicId || groupByMechanic);

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-base font-semibold">
          {canManage ? "Historial de fichajes" : "Mis fichajes"}
        </h2>
        <p className="text-sm text-muted-foreground">
          Consulta los tiempos finalizados por día.
        </p>
      </div>

      <PageSurface className="space-y-3" padding="compact">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="icon"
            variant="outline"
            className="h-11 w-11 lg:h-[30px] lg:w-[30px]"
            onClick={() => changeDate(addDays(selectedDate, -1))}
            aria-label="Día anterior"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <div className="relative min-w-[170px] flex-1 md:max-w-[210px]">
            <CalendarDays className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              type="date"
              value={selectedDate}
              max={today}
              className="pl-9"
              aria-label="Fecha del historial"
              onChange={(event) => changeDate(event.target.value)}
            />
          </div>
          <Button
            type="button"
            size="icon"
            variant="outline"
            className="h-11 w-11 lg:h-[30px] lg:w-[30px]"
            disabled={selectedDate >= today}
            onClick={() => changeDate(addDays(selectedDate, 1))}
            aria-label="Día siguiente"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-11 lg:h-[30px]"
            disabled={selectedDate === today}
            onClick={() => changeDate(today)}
          >
            Hoy
          </Button>
          <Button
            type="button"
            variant="outline"
            className="ml-auto h-11 gap-2 lg:h-[30px]"
            disabled={reportMutation.isPending}
            onClick={handleReport}
          >
            <Share2 className="h-4 w-4" />
            {reportMutation.isPending ? "Generando..." : "Compartir histórico"}
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <HistoryFilterChip
            icon={ClipboardList}
            label="OT"
            selectedId={workOrderId}
            options={workOrderOptions}
            onSelect={setWorkOrderId}
            searchPlaceholder="Buscar matrícula, modelo o nº OT..."
            emptyLabel="No hay OTs con fichajes este día"
            clearLabel="Limpiar filtro de OT"
          />

          {canManage ? (
            <HistoryFilterChip
              icon={UserRound}
              label="Mecánico"
              selectedId={mechanicId || null}
              options={mechanicOptions}
              onSelect={(id) => setMechanicId(id ?? "")}
              searchPlaceholder="Buscar mecánico..."
              emptyLabel="No hay mecánicos disponibles"
              clearLabel="Limpiar filtro de mecánico"
            />
          ) : null}

          {canManage ? (
            <label
              className={`flex h-10 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm font-medium shadow-sm transition-colors ${
                groupByMechanic
                  ? "border-primary/50 bg-primary/5 text-primary"
                  : "border-input bg-background text-foreground"
              }`}
            >
              <input
                type="checkbox"
                checked={groupByMechanic}
                onChange={(event) => setGroupByMechanic(event.target.checked)}
                className="h-4 w-4 rounded border-input accent-primary"
              />
              <span>Agrupar por mecánico</span>
            </label>
          ) : null}

          <Button
            type="button"
            variant="ghost"
            className="h-11 gap-2 rounded-full lg:h-[30px]"
            disabled={!hasCustomFilters}
            onClick={resetFilters}
          >
            <RotateCcw className="h-4 w-4" />
            Restablecer
          </Button>
        </div>
      </PageSurface>

      {historyQuery.isLoading ? (
        <div className="rounded-xl border bg-white p-8 text-center text-sm text-muted-foreground">
          Cargando historial...
        </div>
      ) : null}
      {historyQuery.isError ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-5 text-sm text-destructive">
          {getErrorMessage(historyQuery.error)}
        </div>
      ) : null}
      {historyQuery.data && entries.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-white p-8 text-center">
          <p className="font-medium">No hay fichajes para esta consulta</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Prueba con otra fecha o restablece los filtros.
          </p>
        </div>
      ) : null}

      {historyQuery.data && entries.length > 0 ? (
        groupByMechanic && canManage ? (
          <div className="space-y-4">
            {groupedEntries.map((group) => (
              <div key={group.userId} className="space-y-2">
                <div className="flex items-center justify-between gap-3 px-1">
                  <h3 className="font-semibold">{group.label}</h3>
                  <span className="text-sm font-semibold tabular-nums text-primary">
                    {formatElapsedSeconds(group.totalSeconds)}
                  </span>
                </div>
                <TimeEntriesTable
                  entries={group.entries}
                  variant="history"
                  showActions={canManage}
                  showTotal
                  onEdit={onEdit}
                  onSelect={(entry) =>
                    setSelectedEntry(entry as HistoryTimeEntry)
                  }
                />
              </div>
            ))}
            <div className="flex items-center justify-between rounded-xl border bg-primary/5 px-4 py-3 font-semibold">
              <span>Total general</span>
              <span className="tabular-nums text-primary">
                {formatElapsedSeconds(historyQuery.data.totalSeconds)}
              </span>
            </div>
          </div>
        ) : (
          <TimeEntriesTable
            entries={entries}
            variant="history"
            showActions={canManage}
            showTotal
            onEdit={onEdit}
            onSelect={(entry) => setSelectedEntry(entry as HistoryTimeEntry)}
          />
        )
      ) : null}

      <AdaptiveDrawer
        open={Boolean(selectedEntry)}
        onOpenChange={(open) => !open && setSelectedEntry(null)}
        title="Detalle del fichaje"
        isDirty={false}
        initialSnap="compact"
        footer={
          selectedEntry && canManage ? (
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-11 flex-1 gap-2"
                onClick={() => {
                  onEdit?.(selectedEntry);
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
                className="h-11 w-11"
                disabled={deleteMutation.isPending}
                onClick={() => void handleDelete(selectedEntry)}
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
            <DetailField label="OT / Vehículo">
              {getTimeEntryWorkOrderLabel(selectedEntry)}
            </DetailField>
            <DetailField label="Mecánico">
              {getTimeEntryUserLabel(selectedEntry)}
            </DetailField>
            <DetailField label="Inicio">
              {formatDateTime(selectedEntry.startedAt)}
            </DetailField>
            <DetailField label="Fin">
              {formatDateTime(selectedEntry.finishedAt)}
            </DetailField>
            <DetailField label="Duración">
              <EntryDuration
                startedAt={selectedEntry.startedAt}
                finishedAt={selectedEntry.finishedAt}
              />
            </DetailField>
            <DetailField label="Servicio">
              {selectedEntry.workOrderService?.name ?? "—"}
            </DetailField>
            <div className="col-span-2">
              <DetailField label="Notas">
                {selectedEntry.notes || "—"}
              </DetailField>
            </div>
          </div>
        ) : null}
      </AdaptiveDrawer>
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
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <div className="text-sm font-medium">{children}</div>
    </div>
  );
}

function groupEntriesByMechanic(entries: HistoryTimeEntry[]) {
  const groups = entries.reduce((result, entry) => {
    const current = result.get(entry.userId) ?? {
      userId: entry.userId,
      label: getTimeEntryUserLabel(entry),
      entries: [] as HistoryTimeEntry[],
      totalSeconds: 0,
    };
    current.entries.push(entry);
    current.totalSeconds += entry.durationSeconds;
    result.set(entry.userId, current);
    return result;
  }, new Map<string, { userId: string; label: string; entries: HistoryTimeEntry[]; totalSeconds: number }>());
  return [...groups.values()];
}

function getDayRange(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  const from = new Date(year, month - 1, day);
  const to = new Date(year, month - 1, day + 1);
  return { from: from.toISOString(), to: to.toISOString() };
}

function toDateInputValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDays(value: string, amount: number) {
  const [year, month, day] = value.split("-").map(Number);
  return toDateInputValue(new Date(year, month - 1, day + amount));
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
