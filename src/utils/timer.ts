import type { ActiveBlock, DayData, TimetableSettings } from "../types";
import { getExtendedRange, toExtendedMinutes } from "./time";
import { activeEndExt, getRestMinutes } from "./rest";

/**
 * Given the day's events + timetable range, find which block "now" falls
 * into: an active event, that event's own internal rest tail, a rest gap
 * between/around events, or nothing (before start / after end of the
 * timetable).
 *
 * nowExt: current time expressed in the same "extended minutes" space as
 * the timetable range (i.e. already shifted +1440 if it's past midnight
 * relative to the range start).
 */
export function detectActiveBlock(
  day: DayData,
  settings: TimetableSettings,
  nowExt: number
): ActiveBlock {
  const range = getExtendedRange(settings);

  // An excluded ("제외") event doesn't exist as far as the timer is
  // concerned — its time is just part of the surrounding rest gap.
  const events = day.events
    .filter((e) => !e.excluded)
    .map((e) => {
      const s = toExtendedMinutes(e.start, range.start);
      let en = toExtendedMinutes(e.end, range.start);
      if (en <= s) en += 1440; // event itself crosses midnight
      return { ...e, s, en, activeEnd: activeEndExt(s, en, getRestMinutes(e)) };
    })
    .sort((a, b) => a.s - b.s);

  if (nowExt < range.start || nowExt > range.end) {
    return { kind: "none", title: "", color: "", remainingMinutes: 0, totalMinutes: 0 };
  }

  // 1) Inside an event's own active (colored) portion?
  for (const ev of events) {
    if (nowExt >= ev.s && nowExt < ev.activeEnd) {
      return {
        kind: "event",
        title: ev.title,
        color: ev.color,
        remainingMinutes: ev.activeEnd - nowExt,
        totalMinutes: ev.activeEnd - ev.s,
        isBig: ev.isBig,
        id: ev.id,
      };
    }
    // 1b) Inside that same event's internal rest tail?
    if (nowExt >= ev.activeEnd && nowExt < ev.en) {
      return {
        kind: "rest",
        title: "REST",
        color: "#B0B0B0",
        remainingMinutes: ev.en - nowExt,
        totalMinutes: ev.en - ev.activeEnd,
      };
    }
  }

  // 2) In a rest gap. Find the gap's true boundaries (previous event end /
  // timetable start, and next event start / timetable end) so the
  // remaining time is computed against the *whole* gap, not just "now to
  // next event".
  let gapStart = range.start;
  let gapEnd = range.end;
  for (const ev of events) {
    if (ev.en <= nowExt && ev.en > gapStart) gapStart = ev.en;
    if (ev.s > nowExt && ev.s < gapEnd) gapEnd = ev.s;
  }

  if (gapEnd <= gapStart) {
    return { kind: "none", title: "", color: "", remainingMinutes: 0, totalMinutes: 0 };
  }

  return {
    kind: "rest",
    title: "REST",
    color: "#B0B0B0",
    remainingMinutes: gapEnd - nowExt,
    totalMinutes: gapEnd - gapStart,
  };
}

export interface TimerCircles {
  /** Fraction (0..1) filled on the big 60-minute circle. */
  bigFraction: number;
  /** Fractions (0..1) for each additional small circle, in order. */
  smallFractions: number[];
}

/**
 * Decompose a remaining-minutes value into a "main" dial that always shows
 * the currently-ticking-down partial hour, plus a queue of full 60-minute
 * dials waiting behind it (each stays full until the main dial empties and
 * the next hour rotates into its place):
 *  - remaining <= 60: main = remaining/60 fraction, no queued dials.
 *  - remaining > 60, not an exact multiple of 60: main = the leftover
 *    remainder (< 60) that's currently counting down; every full 60-minute
 *    chunk still ahead becomes one full (fraction 1) queued dial.
 *  - remaining is an exact multiple of 60 (and > 60): main shows one full
 *    hour (fraction 1, currently counting), the rest become queued dials.
 */
export function computeTimerCircles(remainingMinutes: number): TimerCircles {
  const remaining = Math.max(0, remainingMinutes);
  const fullChunks = Math.floor(remaining / 60);
  const remainder = remaining % 60;

  if (remainder > 0) {
    return { bigFraction: remainder / 60, smallFractions: Array(fullChunks).fill(1) };
  }
  if (fullChunks === 0) {
    return { bigFraction: 0, smallFractions: [] };
  }
  return { bigFraction: 1, smallFractions: Array(fullChunks - 1).fill(1) };
}
