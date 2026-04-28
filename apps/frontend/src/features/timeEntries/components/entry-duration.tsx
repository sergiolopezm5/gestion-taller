import { useLiveDuration, formatDuration } from "../hooks/use-live-duration";

export function EntryDuration({
  startedAt,
  finishedAt,
}: {
  startedAt: string;
  finishedAt: string | null;
}) {
  const live = useLiveDuration(finishedAt ? null : startedAt);
  if (finishedAt) {
    return <span>{formatDuration(startedAt, finishedAt)}</span>;
  }
  return (
    <span className="font-mono tabular-nums text-green-600 dark:text-green-400">
      {live}
    </span>
  );
}
