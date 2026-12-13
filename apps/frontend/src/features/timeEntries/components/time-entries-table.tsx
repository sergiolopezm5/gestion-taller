import { useEffect, useMemo, useState } from "react";
import { Pencil, Square, Trash2 } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useAppAlert } from "@/shared/ui/use-app-alert";
import { formatDateTime } from "@/shared/lib/format";
import {
  stopEntryRequest,
  adminDeleteEntryRequest,
} from "../api/time-entries-api";
import type { TimeEntry } from "../model/types";
import { EntryDuration } from "./entry-duration";
import { useIsMobile } from "@/shared/hooks/use-is-mobile";
import { formatElapsedSeconds } from "../hooks/use-live-duration";
import {
  getTimeEntryUserLabel,
  getTimeEntryVehicleLabel,
  getTimeEntryWorkOrderLabel,
} from "../lib/time-entry-display";

export function TimeEntriesTable({
  entries,
  showActions = false,
  variant = "full",
  onEdit,
  onSelect,
  embedded = false,
  showTotal = false,
}: {
  entries: TimeEntry[];
  showActions?: boolean;
  variant?: "full" | "service" | "history";
  onEdit?: (entry: TimeEntry) => void;
  onSelect?: (entry: TimeEntry) => void;
  embedded?: boolean;
  showTotal?: boolean;
}) {
  const { confirm } = useAppAlert();
  const qc = useQueryClient();
  const isMobile = useIsMobile();
  const hasActiveEntry = entries.some((entry) => !entry.finishedAt);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!showTotal || !hasActiveEntry) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasActiveEntry, showTotal]);

  const totalSeconds = useMemo(
    () =>
      entries.reduce((total, entry) => {
        const start = new Date(entry.startedAt).getTime();
        const end = entry.finishedAt
          ? new Date(entry.finishedAt).getTime()
          : now;
        if (!Number.isFinite(start) || !Number.isFinite(end)) return total;
        return total + Math.max(0, Math.floor((end - start) / 1000));
      }, 0),
    [entries, now],
  );

  const stopMutation = useMutation({
    mutationFn: (id: string) => stopEntryRequest(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["time-entries"] });
      qc.invalidateQueries({ queryKey: ["work-order-services"] });
      qc.invalidateQueries({ queryKey: ["work-order-detail"] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminDeleteEntryRequest(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["time-entries"] });
      qc.invalidateQueries({ queryKey: ["work-order-services"] });
      qc.invalidateQueries({ queryKey: ["work-order-detail"] });
    },
  });

  async function handleStop(entry: TimeEntry) {
    const ok = await confirm({
      tone: "warning",
      title: "Parar fichaje",
      description: `¿Confirmas que quieres parar el fichaje de ${getTimeEntryUserLabel(entry)}?`,
      confirmAction: { label: "Parar" },
    });
    if (!ok) return;
    stopMutation.mutate(entry.id);
  }

  async function handleDelete(entry: TimeEntry) {
    const ok = await confirm({
      tone: "danger",
      title: "Eliminar fichaje",
      description: "¿Eliminar este registro de tiempo? Esta acción no se puede deshacer.",
      confirmAction: { label: "Eliminar", variant: "destructive" },
    });
    if (!ok) return;
    deleteMutation.mutate(entry.id);
  }

  if (entries.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        Sin fichajes registrados
      </p>
    );
  }

  if (isMobile && (variant === "service" || variant === "full" || variant === "history")) {
    const mobileGridClass =
      variant === "history"
        ? "grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_auto]"
        : variant === "full"
        ? "grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.15fr)_auto]"
        : "grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_auto]";

    return (
      <div className={embedded ? "bg-white" : "overflow-hidden rounded-surface border bg-white shadow-card"}>
        <div className={`grid ${mobileGridClass} gap-2 border-b bg-muted/20 px-3 py-2 text-xs font-semibold text-muted-foreground`}>
          {variant === "history" ? <span>OT / Vehículo</span> : <span>Mecánico</span>}
          {variant === "full" ? <span>Servicio</span> : null}
          {variant === "history" ? <span>Mecánico</span> : <span>Inicio</span>}
          <span>Duración</span>
        </div>
        <div className="divide-y">
          {entries.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className={`grid min-h-12 w-full ${mobileGridClass} items-center gap-2 px-3 py-2 text-left text-sm active:bg-muted/30`}
              onClick={() => onSelect?.(entry)}
            >
              <span className="truncate font-medium">
                {variant === "history"
                  ? getTimeEntryWorkOrderLabel(entry)
                  : getTimeEntryUserLabel(entry)}
              </span>
              {variant === "full" ? (
                <span className="truncate text-xs text-muted-foreground">
                  {entry.workOrderService?.name ?? "—"}
                </span>
              ) : null}
              <span className="min-w-0 truncate text-xs text-muted-foreground">
                {variant === "history"
                  ? getTimeEntryUserLabel(entry)
                  : formatDateTime(entry.startedAt)}
              </span>
              <span className="whitespace-nowrap text-xs tabular-nums">
                <EntryDuration startedAt={entry.startedAt} finishedAt={entry.finishedAt} />
              </span>
            </button>
          ))}
          {showTotal ? (
            <div className="flex min-h-12 items-center justify-between gap-4 bg-muted/20 px-3 py-2 text-sm">
              <span className="font-semibold text-foreground">Total</span>
              <span className="font-semibold tabular-nums text-foreground">
                {formatElapsedSeconds(totalSeconds)}
              </span>
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-full rounded-surface border bg-white">
      <div className="overflow-x-auto">
        <table className="w-full text-sm [&_tbody_tr]:h-10 [&_td]:py-0 [&_th]:py-0 [&_thead_tr]:h-9">
          <thead className="bg-muted/30 text-left">
            <tr>
              {variant === "history" ? (
                <th className="px-3 py-2 font-semibold whitespace-nowrap text-muted-foreground">OT / Vehículo</th>
              ) : null}
              <th className="px-3 py-2 font-semibold whitespace-nowrap text-muted-foreground">Mecánico</th>
              {(variant === "full" || variant === "history") && (
                <>
                  <th className="px-3 py-2 font-semibold whitespace-nowrap text-muted-foreground">Servicio</th>
                </>
              )}
              <th className="px-3 py-2 font-semibold whitespace-nowrap text-muted-foreground">Inicio</th>
              <th className="px-3 py-2 font-semibold whitespace-nowrap text-muted-foreground">Fin</th>
              <th className="px-3 py-2 font-semibold whitespace-nowrap text-muted-foreground">Duración</th>
              {showActions && <th className="w-[88px] px-3 py-2" />}
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.id} className="group border-t transition-colors hover:bg-muted/20">
                {variant === "history" ? (
                  <td className="px-3 py-2">
                    <p className="font-medium">#{entry.workOrder.internalNumber}</p>
                    <p className="text-xs text-muted-foreground">{getTimeEntryVehicleLabel(entry)}</p>
                  </td>
                ) : null}
                <td className="px-3 py-2 font-medium">
                  {getTimeEntryUserLabel(entry)}
                </td>
                {(variant === "full" || variant === "history") && (
                  <>
                    <td className="px-3 py-2 text-muted-foreground">
                      {entry.workOrderService?.name ?? "—"}
                    </td>
                  </>
                )}
                <td className="px-3 py-2 tabular-nums">
                  {formatDateTime(entry.startedAt)}
                </td>
                <td className="px-3 py-2 tabular-nums">
                  {entry.finishedAt
                    ? formatDateTime(entry.finishedAt)
                    : <span className="text-green-600 text-xs font-medium">Activo</span>}
                </td>
                <td className="px-3 py-2">
                  <EntryDuration
                    startedAt={entry.startedAt}
                    finishedAt={entry.finishedAt}
                  />
                </td>
                {showActions && (
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1">
                      {!entry.finishedAt && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-11 w-11 text-amber-600 lg:h-[30px] lg:w-[30px]"
                          onClick={() => handleStop(entry)}
                          disabled={stopMutation.isPending}
                          title="Parar fichaje"
                        >
                          <Square className="h-4 w-4 fill-current" />
                        </Button>
                      )}
                      {onEdit && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-11 w-11 lg:h-[30px] lg:w-[30px]"
                          onClick={() => onEdit(entry)}
                          title="Editar"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-11 w-11 text-destructive hover:text-destructive lg:h-[30px] lg:w-[30px]"
                        onClick={() => handleDelete(entry)}
                        disabled={deleteMutation.isPending}
                        title="Eliminar"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                )}
              </tr>
            ))}
            {showTotal ? (
              <tr className="border-t bg-muted/20 font-semibold">
                {variant === "history" ? (
                  <td colSpan={5} className="px-3 py-2 text-right">Total</td>
                ) : (
                  <>
                    <td colSpan={variant === "full" ? 3 : 2} className="px-3 py-2" />
                    <td className="px-3 py-2">Total</td>
                  </>
                )}
                <td className="px-3 py-2 tabular-nums">
                  {formatElapsedSeconds(totalSeconds)}
                </td>
                {showActions ? <td className="px-3 py-2" /> : null}
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
