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

export function TimeEntriesTable({
  entries,
  showActions = false,
  variant = "full",
  onEdit,
  onSelect,
  embedded = false,
}: {
  entries: TimeEntry[];
  showActions?: boolean;
  variant?: "full" | "service";
  onEdit?: (entry: TimeEntry) => void;
  onSelect?: (entry: TimeEntry) => void;
  embedded?: boolean;
}) {
  const { confirm } = useAppAlert();
  const qc = useQueryClient();
  const isMobile = useIsMobile();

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
      title: "Parar ticaje",
      description: `¿Confirmas que quieres parar el ticaje de ${entry.user.email}?`,
      confirmAction: { label: "Parar" },
    });
    if (!ok) return;
    stopMutation.mutate(entry.id);
  }

  async function handleDelete(entry: TimeEntry) {
    const ok = await confirm({
      tone: "danger",
      title: "Eliminar ticaje",
      description: "¿Eliminar este registro de tiempo? Esta acción no se puede deshacer.",
      confirmAction: { label: "Eliminar", variant: "destructive" },
    });
    if (!ok) return;
    deleteMutation.mutate(entry.id);
  }

  if (entries.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        Sin ticajes registrados
      </p>
    );
  }

  if (isMobile && (variant === "service" || variant === "full")) {
    const mobileGridClass =
      variant === "full"
        ? "grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.15fr)_auto]"
        : "grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_auto]";

    return (
      <div className={embedded ? "bg-white" : "overflow-hidden rounded-xl border bg-white"}>
        <div className={`grid ${mobileGridClass} gap-2 border-b bg-muted/20 px-3 py-2 text-xs font-semibold text-muted-foreground`}>
          <span>Mecánico</span>
          {variant === "full" ? <span>Servicio</span> : null}
          <span>Inicio</span>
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
              <span className="truncate font-medium">{entry.user.email}</span>
              {variant === "full" ? (
                <span className="truncate text-xs text-muted-foreground">
                  {entry.workOrderService?.name ?? "—"}
                </span>
              ) : null}
              <span className="min-w-0 text-xs tabular-nums text-muted-foreground">
                {formatDateTime(entry.startedAt)}
              </span>
              <span className="whitespace-nowrap text-xs tabular-nums">
                <EntryDuration startedAt={entry.startedAt} finishedAt={entry.finishedAt} />
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border bg-white">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/30 text-left">
            <tr>
              <th className="px-3 py-2 font-semibold whitespace-nowrap text-muted-foreground">Mecánico</th>
              {variant === "full" && (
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
                <td className="px-3 py-2 font-medium">
                  {entry.user.email}
                </td>
                {variant === "full" && (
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
                          className="h-11 w-11 text-amber-600 md:h-7 md:w-7"
                          onClick={() => handleStop(entry)}
                          disabled={stopMutation.isPending}
                          title="Parar ticaje"
                        >
                          <Square className="h-4 w-4 fill-current" />
                        </Button>
                      )}
                      {onEdit && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-11 w-11 md:h-7 md:w-7"
                          onClick={() => onEdit(entry)}
                          title="Editar"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-11 w-11 text-destructive hover:text-destructive md:h-7 md:w-7"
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
          </tbody>
        </table>
      </div>
    </div>
  );
}
