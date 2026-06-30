import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/model/auth-store";
import { queryKeys } from "@/shared/api/query-keys";
import { getTimeEntriesRequest } from "../api/time-entries-api";

const CAN_CLOCK_IN_ROLES = ["MECHANIC", "ADMIN", "SUPERADMIN"] as const;

export function useMyActiveTimeEntry() {
  const { user } = useAuth();
  const canClockIn = CAN_CLOCK_IN_ROLES.includes(
    user?.role as (typeof CAN_CLOCK_IN_ROLES)[number],
  );

  const query = useQuery({
    queryKey: queryKeys.myActiveTimeEntry(user?.userId),
    queryFn: () =>
      getTimeEntriesRequest({ active: "true", userId: user!.userId }),
    enabled: Boolean(user?.userId && canClockIn),
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
    select: (entries) =>
      entries.find(
        (entry) => !entry.finishedAt && entry.userId === user?.userId,
      ) ?? null,
  });

  return {
    ...query,
    activeEntry: query.data ?? null,
    canClockIn,
  };
}
