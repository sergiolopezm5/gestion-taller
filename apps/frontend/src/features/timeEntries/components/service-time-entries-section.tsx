import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Clock, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { queryKeys } from "@/shared/api/query-keys";
import { formatMinutes } from "@/shared/lib/format";
import { getTimeEntriesRequest } from "../api/time-entries-api";
import type { TimeEntry } from "../model/types";
import type { WorkOrderService } from "@/features/workOrderServices/model/types";
import { AdminCreateEntryDialog } from "./admin-create-entry-dialog";
import { TimeEntriesTable } from "./time-entries-table";

function formatSignedMinutes(minutes: number) {
  if (minutes === 0) return "0min";
  return `${minutes > 0 ? "+" : "-"}${formatMinutes(Math.abs(minutes))}`;
}

function getDeviationTone(minutes: number) {
  if (minutes > 0) return "text-red-700";
  if (minutes < 0) return "text-emerald-700";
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
    <span className="inline-flex items-center gap-1.5 rounded-md bg-white px-2 py-1 text-xs text-muted-foreground ring-1 ring-border">
      <span>{label}</span>
      <strong className={className ?? "text-foreground"}>{value}</strong>
    </span>
  );
}

export function ServiceTimeEntriesSection({
  workOrderServiceId,
  service,
  defaultOpen = false,
  onStartTimer,
  canStartTimer = true,
}: {
  workOrderServiceId: string;
  service?: WorkOrderService;
  defaultOpen?: boolean;
  onStartTimer?: () => void;
  canStartTimer?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [editingEntry, setEditingEntry] = useState<TimeEntry | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.serviceTimeEntries(workOrderServiceId),
    queryFn: () => getTimeEntriesRequest({ workOrderServiceId }),
    enabled: open,
  });

  const entries = data ?? [];
  const deviation = service ? service.workedMinutes - service.estimatedMinutes : 0;

  return (
    <div className="overflow-hidden rounded-xl border bg-white shadow-sm">
      <div className="flex w-full flex-col gap-3 border-b bg-slate-50/70 px-4 py-3 text-left md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 items-center gap-2">
          <Clock className="h-4 w-4 text-primary" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-foreground">
              Fichajes del servicio
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {service ? (
            <>
              <MetricPill label="Est." value={formatMinutes(service.estimatedMinutes)} />
              <MetricPill label="Trab." value={formatMinutes(service.workedMinutes)} />
              <MetricPill label="Fact." value={formatMinutes(service.billedMinutes)} />
              <MetricPill
                label="Desv."
                value={formatSignedMinutes(deviation)}
                className={getDeviationTone(deviation)}
              />
            </>
          ) : null}
          {onStartTimer && canStartTimer ? (
            <Button
              type="button"
              size="sm"
              className="gap-1.5"
              onClick={onStartTimer}
            >
              <Play className="h-3.5 w-3.5" />
              Iniciar ticaje
            </Button>
          ) : null}
          <button
            type="button"
            className="grid h-8 w-8 place-items-center rounded-md text-muted-foreground hover:bg-white hover:text-foreground"
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? "Contraer fichajes" : "Expandir fichajes"}
          >
            {open ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {open ? (
        <div className="p-3">
          {isLoading ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              Cargando ticajes...
            </p>
          ) : (
            <TimeEntriesTable
              entries={entries}
              showActions
              variant="service"
              onEdit={setEditingEntry}
            />
          )}
        </div>
      ) : null}

      <AdminCreateEntryDialog
        open={Boolean(editingEntry)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setEditingEntry(null);
        }}
        editingEntry={editingEntry}
      />
    </div>
  );
}
