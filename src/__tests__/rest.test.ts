import { describe, it, expect } from "vitest";
import type { DayData, TimetableSettings } from "../types";
import { detectActiveBlock, computeTimerCircles } from "../utils/timer";
import { getExtendedRange, toExtendedMinutes } from "../utils/time";
import { getSlots, internalRestGrayStart, slotIndexForExt } from "../utils/grid";
import { getRestMinutes, clampRestMinutes, activeEndExt } from "../utils/rest";

const settings: TimetableSettings = { startTime: "07:00", endTime: "02:00" };

function nowExtFor(hhmm: string) {
  const range = getExtendedRange(settings);
  return toExtendedMinutes(hhmm, range.start);
}

function dayWithExercise(restMinutes: number): DayData {
  return {
    date: "2026-08-14",
    big3: ["", "", ""],
    smallThings: [],
    timetableSettings: null,
    events: [
      {
        id: "e1",
        title: "운동",
        start: "12:00",
        end: "13:00",
        color: "#5B9BD5",
        evaluation: null,
        restMinutes,
      },
    ],
  };
}

describe("getRestMinutes / clampRestMinutes", () => {
  it("defaults to 0 for events saved before this feature existed (TEST O)", () => {
    const legacyEvent = { title: "x" } as { restMinutes?: number };
    expect(getRestMinutes(legacyEvent)).toBe(0);
  });

  it("TEST J: 60-min event with restMinutes 10 -> active duration 50, rest duration 10", () => {
    const activeEnd = activeEndExt(0, 60, 10);
    expect(activeEnd).toBe(50);
    expect(60 - activeEnd).toBe(10);
  });

  it("clamps +5/-5 within [0, duration-5]", () => {
    expect(clampRestMinutes(0, 5, 60)).toBe(5);
    expect(clampRestMinutes(55, 5, 60)).toBe(55); // already at max for a 60-min event
    expect(clampRestMinutes(0, -5, 60)).toBe(0); // can't go below 0
    expect(clampRestMinutes(50, 5, 60)).toBe(55);
  });
});

describe("TEST K & L: 12:00~13:00 event with REST 10min, B timer", () => {
  it("TEST K: at 12:45, BLUE/event timer remaining = 5", () => {
    const day = dayWithExercise(10);
    const active = detectActiveBlock(day, settings, nowExtFor("12:45"));
    expect(active.kind).toBe("event");
    expect(active.title).toBe("운동");
    expect(active.remainingMinutes).toBe(5);
  });

  it("TEST L: at 12:50, GRAY REST timer remaining = 10", () => {
    const day = dayWithExercise(10);
    const active = detectActiveBlock(day, settings, nowExtFor("12:50"));
    expect(active.kind).toBe("rest");
    expect(active.remainingMinutes).toBe(10);
  });

  it("switches back to normal gap REST once the event (incl. internal rest) fully ends at 13:00", () => {
    const day = dayWithExercise(10);
    const active = detectActiveBlock(day, settings, nowExtFor("13:00"));
    expect(active.kind).toBe("rest");
    // still REST (gap to end of timetable / next event), just no longer "internal"
  });

  it("with restMinutes 0, the whole hour is a single BLUE block (no behavior change)", () => {
    const day = dayWithExercise(0);
    const active = detectActiveBlock(day, settings, nowExtFor("12:45"));
    expect(active.kind).toBe("event");
    expect(active.remainingMinutes).toBe(15);
  });
});

describe("TEST M & N: internal REST gray fraction within a 30-min cell", () => {
  const slots = getSlots(settings);
  const lastCellIndex = slotIndexForExt(nowExtFor("12:30"), slots); // 12:30-13:00 cell
  const prevCellIndex = slotIndexForExt(nowExtFor("12:00"), slots); // 12:00-12:30 cell

  it("TEST M: REST 10min -> last 30-min cell's last 1/3 is gray", () => {
    const extStart = nowExtFor("12:00");
    const extEnd = nowExtFor("13:00");
    const grayStart = internalRestGrayStart(slots[lastCellIndex], extStart, extEnd, 10);
    // gray occupies the last 10/30 = 1/3 of the cell -> colored fraction = 2/3
    expect(grayStart).toBeCloseTo(2 / 3, 5);
  });

  it("REST 5min -> last cell's last 1/6 is gray", () => {
    const extStart = nowExtFor("12:00");
    const extEnd = nowExtFor("13:00");
    const grayStart = internalRestGrayStart(slots[lastCellIndex], extStart, extEnd, 5);
    expect(grayStart).toBeCloseTo(5 / 6, 5);
  });

  it("REST 30min -> last cell is fully gray, previous cell untouched", () => {
    const extStart = nowExtFor("12:00");
    const extEnd = nowExtFor("13:00");
    expect(internalRestGrayStart(slots[lastCellIndex], extStart, extEnd, 30)).toBeCloseTo(0, 5);
    expect(internalRestGrayStart(slots[prevCellIndex], extStart, extEnd, 30)).toBeCloseTo(1, 5);
  });

  it("TEST N: REST 40min -> last cell fully gray, previous cell's last 10min gray", () => {
    const extStart = nowExtFor("12:00");
    const extEnd = nowExtFor("13:00");
    const lastGrayStart = internalRestGrayStart(slots[lastCellIndex], extStart, extEnd, 40);
    expect(lastGrayStart).toBeCloseTo(0, 5); // fully gray
    const prevGrayStart = internalRestGrayStart(slots[prevCellIndex], extStart, extEnd, 40);
    // activeEnd = 13:00-40min = 12:20 -> within the 12:00-12:30 cell at 2/3
    expect(prevGrayStart).toBeCloseTo(2 / 3, 5);
  });

  it("restMinutes 0 -> no gray anywhere (grayStart is always 1)", () => {
    const extStart = nowExtFor("12:00");
    const extEnd = nowExtFor("13:00");
    expect(internalRestGrayStart(slots[lastCellIndex], extStart, extEnd, 0)).toBe(1);
  });
});

describe("TEST Q & R: small timer decomposition unaffected by REST work", () => {
  it("TEST Q: 105 minutes remaining -> MAIN shows the 45min remainder, one full hour queued", () => {
    const circles = computeTimerCircles(105);
    expect(circles.bigFraction).toBe(45 / 60);
    expect(circles.smallFractions).toEqual([1]);
  });

  it("TEST R: 150 minutes remaining -> MAIN shows the 30min remainder, two full hours queued", () => {
    const circles = computeTimerCircles(150);
    expect(circles.bigFraction).toBe(30 / 60);
    expect(circles.smallFractions).toEqual([1, 1]);
  });
});
