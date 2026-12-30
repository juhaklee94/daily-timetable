import { useEffect, useState } from "react";

/**
 * Returns the current Date, refreshed on a short interval so the UI
 * (clock, timer, progress overlay) stays live without relying on
 * per-minute boundaries only.
 */
export function useCurrentTime(intervalMs: number = 1000): Date {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);

  return now;
}
