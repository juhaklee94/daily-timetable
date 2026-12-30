import type { EventItem } from "../types";

export const REST_STEP_MINUTES = 5;

/** Always read an event's rest minutes through this — handles data saved
 * before this field existed (undefined -> 0) so old LocalStorage entries
 * keep working unmodified. */
export function getRestMinutes(event: Pick<EventItem, "restMinutes">): number {
  return event.restMinutes ?? 0;
}

/** The extended-minute instant at which the event's own color/"active"
 * portion ends and its internal rest begins. Equal to extEnd when there is
 * no rest. */
export function activeEndExt(extStart: number, extEnd: number, restMinutes: number): number {
  return Math.max(extStart, extEnd - restMinutes);
}

/** Clamp a +/-5 adjustment to an event's restMinutes so it always stays
 * within 0 <= restMinutes < durationMinutes (steps of 5 minutes). */
export function clampRestMinutes(current: number, delta: number, durationMinutes: number): number {
  const maxRest = Math.max(0, durationMinutes - REST_STEP_MINUTES);
  const next = current + delta;
  return Math.min(Math.max(next, 0), maxRest);
}
