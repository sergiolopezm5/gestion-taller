import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageContainer } from "@/shared/ui/page-container";
import { LoadingState, ErrorState } from "@/shared/ui/states";
import { useAuth } from "@/features/auth/model/auth-store";
import { queryKeys } from "@/shared/api/query-keys";
import { getTimeEntriesRequest } from "../api/time-entries-api";
import type { TimeEntry } from "../model/types";
import { ActiveTimerWidget } from "../components/active-timer-widget";
import { StartTimerModal } from "../components/start-timer-modal";
import { ActiveEntriesList } from "../components/active-entries-list";
import { AdminCreateEntryDialog } from "../components/admin-create-entry-dialog";
import { TimeEntriesTable } from "../components/time-entries-table";

const CAN_CLOCK_IN_ROLES = ["MECHANIC", "ADMIN", "SUPERADMIN"] as const;
const MANAGEMENT_ROLES = [
  "RECEPTIONIST",
  "ADMINISTRATION",
  "ADMIN",
  "SUPERADMIN",
] as const;

function canClockIn(role: string | undefined): boolean {
  return CAN_CLOCK_IN_ROLES.includes(role as (typeof CAN_CLOCK_IN_ROLES)[number]);
}

function canManage(role: string | undefined): boolean {
  return MANAGEMENT_ROLES.includes(
    role as (typeof MANAGEMENT_ROLES)[number],
  );
}

export function TimeTrackingPage() {
  const { user } = useAuth();
  const role = user?.role;

  const [startModalOpen, setStartModalOpen] = useState(false);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<TimeEntry | null>(null);
  const [linkServiceEntry, setLinkServiceEntry] = useState<TimeEntry | null>(
    null,
  );

  const myEntriesQuery = useQuery({
    queryKey: queryKeys.timeEntries(),
    queryFn: () => getTimeEntriesRequest(),
    enabled: canClockIn(role),
    refetchInterval: 15_000,
  });

  const allEntriesQuery = useQuery({
    queryKey: queryKeys.timeEntries(),
    queryFn: () => getTimeEntriesRequest(),
    enabled: canManage(role) && !canClockIn(role),
  });

  const myEntries = myEntriesQuery.data ?? [];
  const myActiveEntry = myEntries.find((e) => !e.finishedAt && e.userId === user?.userId) ?? null;

  const isLoading = myEntriesQuery.isLoading || allEntriesQuery.isLoading;
  const isError = myEntriesQuery.isError || allEntriesQuery.isError;

  if (isLoading) return <LoadingState />;
  if (isError) return <ErrorState message="Error al cargar los ticajes" />;

  return (
    <PageContainer>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Ticajes</h1>
            <p className="text-sm text-muted-foreground">
              Registro de tiempo en vehículos
            </p>
          </div>
          <div className="flex gap-2">
            {canManage(role) && (
              <Button
                variant="outline"
                className="gap-2"
                onClick={() => setCreateDialogOpen(true)}
              >
                <Plus className="h-4 w-4" />
                Crear ticaje
              </Button>
            )}
            {canClockIn(role) && !myActiveEntry && (
              <Button
                className="gap-2"
                onClick={() => setStartModalOpen(true)}
              >
                <Plus className="h-4 w-4" />
                Iniciar ticaje
              </Button>
            )}
          </div>
        </div>

        {/* My active timer - for mechanics and admins who can clock in */}
        {canClockIn(role) && (
          <section className="space-y-3">
            {myActiveEntry ? (
              <ActiveTimerWidget
                entry={myActiveEntry}
                onLinkService={(e) => {
                  setLinkServiceEntry(e);
                  setCreateDialogOpen(true);
                }}
              />
            ) : (
              <div className="rounded-xl border border-dashed p-6 text-center">
                <p className="text-sm text-muted-foreground">
                  No tienes ningún ticaje activo
                </p>
                <Button
                  variant="outline"
                  className="mt-3 gap-2"
                  onClick={() => setStartModalOpen(true)}
                >
                  <Plus className="h-4 w-4" />
                  Iniciar ticaje
                </Button>
              </div>
            )}
          </section>
        )}

        {/* Active timers list - for management roles */}
        {canManage(role) && (
          <section className="space-y-3">
            <h2 className="text-base font-semibold">Ticajes activos ahora</h2>
            <ActiveEntriesList onEdit={(e) => setEditingEntry(e)} />
          </section>
        )}

        {/* History */}
        <section className="space-y-3">
          <h2 className="text-base font-semibold">
            {canManage(role) ? "Historial de ticajes" : "Mis ticajes"}
          </h2>
          <TimeEntriesTable
            entries={
              canManage(role)
                ? (allEntriesQuery.data ?? myEntries)
                : myEntries.filter((e) => e.finishedAt)
            }
            showActions={canManage(role)}
            onEdit={canManage(role) ? (e) => setEditingEntry(e) : undefined}
          />
        </section>
      </div>

      {/* Modals */}
      <StartTimerModal
        open={startModalOpen}
        onOpenChange={setStartModalOpen}
      />

      <AdminCreateEntryDialog
        open={createDialogOpen || Boolean(editingEntry)}
        onOpenChange={(v) => {
          if (!v) {
            setCreateDialogOpen(false);
            setEditingEntry(null);
            setLinkServiceEntry(null);
          }
        }}
        editingEntry={editingEntry ?? (linkServiceEntry ? { ...linkServiceEntry } : null)}
      />
    </PageContainer>
  );
}
