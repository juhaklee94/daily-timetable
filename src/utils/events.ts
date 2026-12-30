import type { EventItem, Evaluation, TimetableSettings } from "../types";
import { getExtendedRange, toExtendedMinutes } from "./time";

export interface ExtendedEvent extends EventItem {
  extStart: number;
  extEnd: number;
}

/** Convert every event's HH:mm strings into extended-minute numbers relative
 * to the timetable's range, so cross-midnight comparisons are simple. */
export function toExtendedEvents(
  events: EventItem[],
  settings: TimetableSettings
): ExtendedEvent[] {
  const range = getExtendedRange(settings);
  return events.map((e) => {
    const extStart = toExtendedMinutes(e.start, range.start);
    let extEnd = toExtendedMinutes(e.end, range.start);
    if (extEnd <= extStart) extEnd += 1440;
    return { ...e, extStart, extEnd };
  });
}

/** BIG events with the same (trimmed) title count as ONE BIG item — e.g.
 * two "계획" blocks marked BIG take a single BIG slot. Untitled events are
 * never grouped with each other. */
export function bigKey(e: EventItem): string {
  const title = e.title.trim();
  return title ? `t:${title}` : `id:${e.id}`;
}

/** Minutes from the Time Box's start for an "HH:mm" time, so events past
 * midnight (earlier clock times than `rangeStart`) sort after the rest of
 * the day. Without `rangeStart`, plain clock order. */
function dayOrderMinutes(hhmm: string, rangeStart?: string): number {
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const m = toMin(hhmm);
  return rangeStart !== undefined && m < toMin(rangeStart) ? m + 1440 : m;
}

/** The distinct BIG items, one representative event per bigKey (the
 * earliest-starting), in the day's time order (see dayOrderMinutes). */
function distinctBigEvents(events: EventItem[], rangeStart?: string): EventItem[] {
  const seen = new Set<string>();
  return events
    .filter((e) => e.isBig)
    .slice()
    .sort((a, b) => dayOrderMinutes(a.start, rangeStart) - dayOrderMinutes(b.start, rangeStart))
    .filter((e) => {
      const key = bigKey(e);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

/** Keeps same-titled events' BIG status in step when `candidate` is saved
 * over `previous` (undefined for a new event): toggling BIG on one turns it
 * on/off for every event with the same title, and an event given the title
 * of an existing BIG item becomes BIG too. Renaming one event out of a BIG
 * group (others still carry the old title) drops its BIG instead of
 * starting a new BIG item — unless the new title is itself a BIG item's.
 * Returns the day's new events. */
export function saveWithBigGroup(events: EventItem[], candidate: EventItem, previous?: EventItem): EventItem[] {
  const key = bigKey(candidate);
  const toggled = !!candidate.isBig !== !!previous?.isBig;
  const isOtherBig = (k: string) => events.some((e) => e.id !== candidate.id && e.isBig && bigKey(e) === k);
  const leftGroup = !!previous?.isBig && bigKey(previous) !== key && isOtherBig(bigKey(previous));
  const groupIsBig = toggled
    ? !!candidate.isBig
    : leftGroup
      ? isOtherBig(key)
      : !!candidate.isBig || isOtherBig(key);
  const saved = { ...candidate, isBig: groupIsBig };
  const others = events.map((e) =>
    e.id !== candidate.id && bigKey(e) === key && !!e.isBig !== groupIsBig ? { ...e, isBig: groupIsBig } : e
  );
  return others.some((e) => e.id === candidate.id)
    ? others.map((e) => (e.id === candidate.id ? saved : e))
    : [...others, saved];
}

/** How many distinct BIG items there are, not counting `exceptKey`'s. */
export function distinctBigCount(events: EventItem[], exceptKey?: string): number {
  return new Set(events.filter((e) => e.isBig).map(bigKey).filter((k) => k !== exceptKey)).size;
}

/** The Memo panel's BIG 3 slots are always derived from events marked
 * `isBig`, in start-time order — never typed in directly. Plain HH:mm
 * string ordering is good enough here (a simple, settings-independent
 * approximation of chronological order); this only decides which 3
 * titles show, not anything time-critical. */
export function deriveBig3(events: EventItem[], rangeStart?: string): [string, string, string] {
  const titles = distinctBigEvents(events, rangeStart)
    .map((e) => e.title)
    .slice(0, 3);
  while (titles.length < 3) titles.push("");
  return titles as [string, string, string];
}

/** Same up-to-3, start-time-ordered BIG events as deriveBig3 above, but
 * returns the actual EventItem objects (id, title, evaluation, ...)
 * instead of just their titles, for anything that needs to act on a
 * specific BIG-marked event — e.g. the Full Calendar's evaluation view,
 * which needs each slot's event id to cycle its `evaluation` field. A
 * slot with no BIG event yet is `null` rather than a fake placeholder. */
export function deriveBig3Events(
  events: EventItem[],
  rangeStart?: string
): [EventItem | null, EventItem | null, EventItem | null] {
  const ordered = distinctBigEvents(events, rangeStart).slice(0, 3);
  return [ordered[0] ?? null, ordered[1] ?? null, ordered[2] ?? null];
}

/** Toggles a BIG event's evaluation mark: x <-> v (circle). An
 * unevaluated event (null) is treated as x, the default. */
export function nextEvaluation(current: Evaluation): Evaluation {
  return current === "circle" ? "x" : "circle";
}

/** Every BIG-tagged event's 1-based slot number (1, 2, or 3), in the same
 * start-time order deriveBig3 already uses above — shared by every BIG
 * indicator that shows a number (the Time Box's compact-layout ring mark,
 * the EventEditor's own BIG toggle). At most 3 events can be marked BIG
 * at all (enforced where isBig gets turned on — see Timetable's
 * commitEvent), so the .slice(0, 3) here is a defensive match with that
 * cap rather than something that normally trims anything. */
export function bigEventOrder(events: EventItem[], rangeStart?: string): Map<string, number> {
  const byKey = new Map<string, number>();
  distinctBigEvents(events, rangeStart)
    .slice(0, 3)
    .forEach((e, i) => byKey.set(bigKey(e), i + 1));
  // Every same-titled BIG event shares its item's number.
  const order = new Map<string, number>();
  for (const e of events) {
    const n = e.isBig ? byKey.get(bigKey(e)) : undefined;
    if (n !== undefined) order.set(e.id, n);
  }
  return order;
}

/** True if [aStart,aEnd) overlaps [bStart,bEnd). */
export function rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/** Check whether a candidate [start,end) extended-minute range overlaps any
 * existing event other than `excludeId`. */
export function hasOverlap(
  events: EventItem[],
  settings: TimetableSettings,
  candidateStart: number,
  candidateEnd: number,
  excludeId?: string
): boolean {
  const ext = toExtendedEvents(events, settings);
  return ext.some(
    (e) => e.id !== excludeId && rangesOverlap(candidateStart, candidateEnd, e.extStart, e.extEnd)
  );
}

/** The day's events that took the most time, longest first: same-titled
 * events summed into one entry (BIG if any of them is), excluded events
 * left out, ties kept in order of first appearance. At most `count` entries. */
export function topTimeSpent(
  events: EventItem[],
  settings: TimetableSettings,
  count = 3
): { title: string; minutes: number; isBig: boolean }[] {
  const totals = new Map<string, { minutes: number; isBig: boolean }>();
  for (const e of toExtendedEvents(
    events.filter((e) => !e.excluded && e.title.trim()),
    settings
  )) {
    const title = e.title.trim();
    const t = totals.get(title) ?? { minutes: 0, isBig: false };
    t.minutes += e.extEnd - e.extStart;
    t.isBig ||= !!e.isBig;
    totals.set(title, t);
  }
  return [...totals]
    .map(([title, t]) => ({ title, minutes: t.minutes, isBig: t.isBig }))
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, count);
}
