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

export function TimeEntriesTable({
  entries,
  showActions = false,
  variant = "full",
  onEdit,
}: {
  entries: TimeEntry[];
  showActions?: boolean;
  variant?: "full" | "service";
  onEdit?: (entry: TimeEntry) => void;
}) {
  const { confirm } = useAppAlert();
  const qc = useQueryClient();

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
                          className="h-7 w-7 text-amber-600"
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
                          className="h-7 w-7"
                          onClick={() => onEdit(entry)}
                          title="Editar"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-destructive hover:text-destructive"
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
