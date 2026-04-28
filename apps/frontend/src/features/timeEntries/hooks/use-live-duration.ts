import { useEffect, useState } from "react";

function calcDuration(startedAt: string): string {
  const ms = Date.now() - new Date(startedAt).getTime();
  if (ms < 0) return "0s";
  const totalSeconds = Math.floor(ms / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function useLiveDuration(startedAt: string | null | undefined): string {
  const [display, setDisplay] = useState(() =>
    startedAt ? calcDuration(startedAt) : "--",
  );

  useEffect(() => {
    if (!startedAt) {
      setDisplay("--");
      return;
    }
    setDisplay(calcDuration(startedAt));
    const id = setInterval(() => setDisplay(calcDuration(startedAt)), 1000);
    return () => clearInterval(id);
  }, [startedAt]);

  return display;
}

export function formatDuration(startedAt: string, finishedAt: string): string {
  const ms = new Date(finishedAt).getTime() - new Date(startedAt).getTime();
  if (ms < 0) return "0m";
  const totalSeconds = Math.floor(ms / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${totalSeconds}s`;
}
