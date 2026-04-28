import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/shared/ui/states";
import { queryKeys } from "@/shared/api/query-keys";
import { useAuth } from "@/features/auth/model/auth-store";
import { getTimeEntriesRequest } from "../api/time-entries-api";
import type { TimeEntry } from "../model/types";
import { TimeEntriesTable } from "./time-entries-table";
import { StartTimerModal } from "./start-timer-modal";
import { AdminCreateEntryDialog } from "./admin-create-entry-dialog";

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
  const role = user?.role as string | undefined;
  const canClockIn = CAN_CLOCK_IN_ROLES.includes(
    role as (typeof CAN_CLOCK_IN_ROLES)[number],
  );
  const canManage = CAN_MANAGE_ROLES.includes(
    role as (typeof CAN_MANAGE_ROLES)[number],
  );

  const [startModalOpen, setStartModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<TimeEntry | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.workOrderTimeEntries(workOrderId),
    queryFn: () => getTimeEntriesRequest({ workOrderId }),
  });

  if (isLoading) return <LoadingState />;

  const entries = data ?? [];

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border bg-white p-3 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {entries.length} ticaje{entries.length !== 1 ? "s" : ""} registrado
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
                Crear ticaje
              </Button>
            )}
            {canClockIn && (
              <Button
                size="sm"
                className="gap-1.5"
                onClick={() => setStartModalOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" />
                Iniciar ticaje
              </Button>
            )}
          </div>
        </div>
      </div>

      <TimeEntriesTable
        entries={entries}
        showActions={canManage}
        onEdit={canManage ? (e) => setEditingEntry(e) : undefined}
      />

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
