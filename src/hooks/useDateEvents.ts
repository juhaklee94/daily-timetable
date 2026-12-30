import { useCallback, useState } from "react";
import type { DateEvent } from "../types";
import { dataStore } from "../utils/storage";
import { useRemoteChange } from "./useRemoteChange";

/** Loads/saves Full Calendar's DateEvents. Completely independent of
 * useDayData — no shared state, no shared storage key, no derived
 * relationship in either direction. */
export function useDateEvents() {
  const [dateEvents, setDateEvents] = useState<DateEvent[]>(() => dataStore.getDateEvents());
  // Edited on another device: show it.
  useRemoteChange((keys) => {
    if (keys.includes("dtb:dateEvents")) setDateEvents(dataStore.getDateEvents());
  });

  const addDateEvent = useCallback((event: DateEvent) => {
    setDateEvents((prev) => {
      const next = [...prev, event];
      dataStore.saveDateEvents(next);
      return next;
    });
  }, []);

  const updateDateEvent = useCallback((id: string, updater: (prev: DateEvent) => DateEvent) => {
    setDateEvents((prev) => {
      const next = prev.map((e) => (e.id === id ? updater(e) : e));
      dataStore.saveDateEvents(next);
      return next;
    });
  }, []);

  const deleteDateEvent = useCallback((id: string) => {
    setDateEvents((prev) => {
      const next = prev.filter((e) => e.id !== id);
      dataStore.saveDateEvents(next);
      return next;
    });
  }, []);

  return { dateEvents, addDateEvent, updateDateEvent, deleteDateEvent };
}
