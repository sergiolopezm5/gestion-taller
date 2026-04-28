import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Clock } from "lucide-react";
import { queryKeys } from "@/shared/api/query-keys";
import { getTimeEntriesRequest } from "../api/time-entries-api";
import { EntryDuration } from "./entry-duration";
import { formatDateTime } from "@/shared/lib/format";

export function ServiceTimeEntriesSection({
  workOrderServiceId,
}: {
  workOrderServiceId: string;
}) {
  const [open, setOpen] = useState(false);

  const { data } = useQuery({
    queryKey: queryKeys.serviceTimeEntries(workOrderServiceId),
    queryFn: () =>
      getTimeEntriesRequest({ workOrderServiceId }),
    enabled: open,
  });

  const entries = data ?? [];

  return (
    <div className="rounded-xl border bg-white">
      <button
        type="button"
        className="flex w-full items-center gap-2 px-4 py-3 text-sm font-medium"
        onClick={() => setOpen((v) => !v)}
      >
        <Clock className="h-4 w-4 text-muted-foreground" />
        <span className="flex-1 text-left">Ticajes de este servicio</span>
        {open ? (
          <ChevronDown className="h-4 w-4 text-muted-foreground" />
        ) : (
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        )}
      </button>

      {open && (
        <div className="border-t px-4 py-3">
          {entries.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Sin ticajes registrados
            </p>
          ) : (
            <div className="space-y-2">
              {entries.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-foreground">
                      {entry.user.email}
                    </p>
                    <p className="text-muted-foreground">
                      {formatDateTime(entry.startedAt)}
                    </p>
                  </div>
                  <EntryDuration
                    startedAt={entry.startedAt}
                    finishedAt={entry.finishedAt}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
