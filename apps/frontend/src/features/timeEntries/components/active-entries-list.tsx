import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "@/shared/api/query-keys";
import { getTimeEntriesRequest } from "../api/time-entries-api";
import type { TimeEntry } from "../model/types";
import { TimeEntriesTable } from "./time-entries-table";
import { LoadingState } from "@/shared/ui/states";

export function ActiveEntriesList({
  onEdit,
}: {
  onEdit?: (entry: TimeEntry) => void;
}) {
  const { data, isLoading } = useQuery({
    queryKey: queryKeys.timeEntries({ active: "true" }),
    queryFn: () => getTimeEntriesRequest({ active: "true" }),
    refetchInterval: 30_000,
  });

  if (isLoading) return <LoadingState />;

  const entries = data ?? [];

  if (entries.length === 0) {
    return (
      <div className="rounded-xl border bg-white p-6 text-center">
        <p className="text-sm text-muted-foreground">No hay fichajes activos ahora mismo</p>
      </div>
    );
  }

  return (
    <TimeEntriesTable
      entries={entries}
      showActions
      onEdit={onEdit}
    />
  );
}
