import type { TimetableSettings } from "../types";

/** Parse "HH:mm" into minutes since 00:00 (0-1439). */
export function parseHHmm(hhmm: string): number {
  const [h, m] = hhmm.split(":").map((v) => parseInt(v, 10));
  return h * 60 + m;
}

/** Format minutes since 00:00 back into "HH:mm". Wraps at 1440. */
export function formatHHmm(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return `${String(h).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

/**
 * Convert a timetable's start/end into an "extended minute" range where
 * end is guaranteed to be > start (crossing midnight adds 1440).
 * e.g. start=07:00 (420), end=02:00 (120) -> { start: 420, end: 1560 }
 */
export function getExtendedRange(settings: TimetableSettings): {
  start: number;
  end: number;
} {
  const start = parseHHmm(settings.startTime);
  let end = parseHHmm(settings.endTime);
  if (end <= start) end += 1440;
  return { start, end };
}

/**
 * Convert a "HH:mm" clock time into extended-minutes space relative to a
 * timetable's start. Used to place events that may cross midnight.
 * If the naive minute value is less than rangeStart, we assume it belongs
 * to "the next day" portion of the range and add 1440.
 */
export function toExtendedMinutes(hhmm: string, rangeStart: number): number {
  let m = parseHHmm(hhmm);
  if (m < rangeStart) m += 1440;
  return m;
}

/** Get current time as extended minutes relative to a given range start. */
export function nowExtendedMinutes(rangeStart: number, now: Date = new Date()): number {
  const m = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  return toExtendedMinutes(formatHHmm(Math.floor(m)) , rangeStart) + (m - Math.floor(m));
}

/** Snap a minute value to the nearest multiple of `step`. */
export function snapMinutes(minutes: number, step: number): number {
  return Math.round(minutes / step) * step;
}

/** Clamp a value between min and max. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Today's date as "YYYY-MM-DD" in local time. */
export function todayISO(): string {
  const d = new Date();
  return dateToISO(d);
}

export function dateToISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function isoToDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map((v) => parseInt(v, 10));
  return new Date(y, m - 1, d);
}

/** The same day `delta` months from `iso` — clamped to that month's last
 * day when it's shorter (e.g. 2026-08-31 + 1 month -> 2026-09-30). */
export function shiftMonth(iso: string, delta: number): string {
  const d = isoToDate(iso);
  const target = new Date(d.getFullYear(), d.getMonth() + delta, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(d.getDate(), lastDay));
  return dateToISO(target);
}

/** 12-hour clock pieces for minutes-since-midnight: "1:05" + "PM". */
export function formatClock12(totalMinutes: number): { time: string; ampm: "AM" | "PM" } {
  const m = ((totalMinutes % 1440) + 1440) % 1440;
  const h24 = Math.floor(m / 60);
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return { time: `${h12}:${String(m % 60).padStart(2, "0")}`, ampm: h24 < 12 ? "AM" : "PM" };
}

/** A "HH" hour label on a 12-hour clock: "08" -> "8", "13" -> "1", "00" -> "12". */
export function hourLabel12(hh: string): string {
  const h = Number(hh) % 12;
  return String(h === 0 ? 12 : h);
}

export function formatMinutesDuration(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = Math.round(totalMinutes % 60);
  if (h <= 0) return `${m}분`;
  if (m <= 0) return `${h}시간`;
  return `${h}시간 ${m}분`;
}
