import { Square, Link2 } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { stopEntryRequest } from "../api/time-entries-api";
import { getWorkOrderVehicleLabel } from "@/features/workOrders/lib/work-order-display";
import type { TimeEntry } from "../model/types";
import { useLiveDuration } from "../hooks/use-live-duration";

export function ActiveTimerWidget({
  entry,
  onLinkService,
}: {
  entry: TimeEntry;
  onLinkService?: (entry: TimeEntry) => void;
}) {
  const qc = useQueryClient();
  const stopMutation = useMutation({
    mutationFn: () => stopEntryRequest(entry.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["time-entries"] });
      qc.invalidateQueries({ queryKey: ["work-order-services"] });
      qc.invalidateQueries({ queryKey: ["work-order-detail"] });
    },
  });
  const duration = useLiveDuration(entry.startedAt);

  return (
    <div className="rounded-xl border border-green-200 bg-green-50 p-4 dark:border-green-800 dark:bg-green-950/40">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-2 w-2 rounded-full bg-green-500 shadow-[0_0_6px_2px_rgba(34,197,94,0.5)]" />
            <span className="text-sm font-semibold text-green-800 dark:text-green-200">
              Fichaje activo
            </span>
          </div>
          <div className="mt-2 space-y-0.5">
            <p className="text-lg font-bold tabular-nums text-green-700 dark:text-green-300">
              {duration}
            </p>
            <p className="text-sm text-foreground font-medium">
              {getWorkOrderVehicleLabel(entry.workOrder, "—")}{" "}
              <span className="text-muted-foreground font-normal text-xs">
                #{entry.workOrder.internalNumber}
              </span>
            </p>
            {entry.workOrderService ? (
              <p className="text-xs text-muted-foreground">
                {entry.workOrderService.name}
              </p>
            ) : (
              <p className="text-xs text-amber-700 italic">Legacy sin servicio vinculado</p>
            )}
          </div>
        </div>

        <div className="flex flex-col items-end gap-2">
          <Button
            size="sm"
            variant="destructive"
            className="gap-1.5"
            onClick={() => stopMutation.mutate()}
            disabled={stopMutation.isPending}
          >
            <Square className="h-3.5 w-3.5 fill-current" />
            Parar
          </Button>
          {!entry.workOrderService && onLinkService && (
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5 text-xs"
              onClick={() => onLinkService(entry)}
            >
              <Link2 className="h-3 w-3" />
              Vincular servicio
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
