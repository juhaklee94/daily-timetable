import { describe, it, expect } from "vitest";
import type { DayData, TimetableSettings } from "../types";
import { detectActiveBlock, computeTimerCircles } from "../utils/timer";
import { getExtendedRange, toExtendedMinutes } from "../utils/time";

const settings: TimetableSettings = { startTime: "07:00", endTime: "02:00" };

function nowExtFor(hhmm: string) {
  const range = getExtendedRange(settings);
  return toExtendedMinutes(hhmm, range.start);
}

function dayWith(events: DayData["events"]): DayData {
  return {
    date: "2026-08-14",
    big3: ["", "", ""],
    smallThings: [],
    timetableSettings: null,
    events,
  };
}

describe("TEST 1-3: event 10:30~12:15", () => {
  const day = dayWith([
    { id: "e1", title: "일", start: "10:30", end: "12:15", color: "#5B9BD5", evaluation: null },
  ]);

  it("TEST 1: at 10:30, remaining = 105min -> MAIN shows the 45min remainder, one full hour queued", () => {
    const active = detectActiveBlock(day, settings, nowExtFor("10:30"));
    expect(active.kind).toBe("event");
    expect(active.remainingMinutes).toBe(105);
    const circles = computeTimerCircles(active.remainingMinutes);
    expect(circles.bigFraction).toBe(45 / 60);
    expect(circles.smallFractions).toEqual([1]);
  });

  it("TEST 2: at 11:00, remaining = 75min -> MAIN shows the 15min remainder, one full hour queued", () => {
    const active = detectActiveBlock(day, settings, nowExtFor("11:00"));
    expect(active.remainingMinutes).toBe(75);
    const circles = computeTimerCircles(active.remainingMinutes);
    expect(circles.bigFraction).toBe(15 / 60);
    expect(circles.smallFractions).toEqual([1]);
  });

  it("extra check (11:15): remaining = 60min = big circle FULL only", () => {
    const active = detectActiveBlock(day, settings, nowExtFor("11:15"));
    expect(active.remainingMinutes).toBe(60);
    const circles = computeTimerCircles(active.remainingMinutes);
    expect(circles.bigFraction).toBe(1);
    expect(circles.smallFractions).toEqual([]);
  });

  it("TEST 3: at 11:45, remaining = 30min = big circle HALF", () => {
    const active = detectActiveBlock(day, settings, nowExtFor("11:45"));
    expect(active.remainingMinutes).toBe(30);
    const circles = computeTimerCircles(active.remainingMinutes);
    expect(circles.bigFraction).toBe(0.5);
    expect(circles.smallFractions).toEqual([]);
  });

  it("event ends at 12:15 -> block should switch away right after", () => {
    const active = detectActiveBlock(day, settings, nowExtFor("12:15"));
    expect(active.kind).not.toBe("event");
  });
});

describe("TEST 4-5: empty gap 12:15~13:45", () => {
  const day = dayWith([
    { id: "e1", title: "아침", start: "10:00", end: "12:15", color: "#5B9BD5", evaluation: null },
    { id: "e2", title: "오후", start: "13:45", end: "15:00", color: "#6FCF97", evaluation: null },
  ]);

  it("TEST 4: at 12:15, rest remaining = 90min -> MAIN shows the 30min remainder, one full gray hour queued", () => {
    const active = detectActiveBlock(day, settings, nowExtFor("12:15"));
    expect(active.kind).toBe("rest");
    expect(active.remainingMinutes).toBe(90);
    const circles = computeTimerCircles(active.remainingMinutes);
    expect(circles.bigFraction).toBe(30 / 60);
    expect(circles.smallFractions).toEqual([1]);
  });

  it("TEST 5: at 13:15, rest remaining = 30min = gray HALF", () => {
    const active = detectActiveBlock(day, settings, nowExtFor("13:15"));
    expect(active.kind).toBe("rest");
    expect(active.remainingMinutes).toBe(30);
    const circles = computeTimerCircles(active.remainingMinutes);
    expect(circles.bigFraction).toBe(0.5);
    expect(circles.smallFractions).toEqual([]);
  });
});

describe("TEST 6: manual minute-resolution event 10:07~11:42", () => {
  it("active block reflects exact minute boundaries, not 15-min snapped", () => {
    const day = dayWith([
      { id: "e1", title: "정밀일정", start: "10:07", end: "11:42", color: "#F2994A", evaluation: null },
    ]);
    const active = detectActiveBlock(day, settings, nowExtFor("10:07"));
    expect(active.kind).toBe("event");
    expect(active.remainingMinutes).toBe(95); // 11:42 - 10:07 = 95 minutes exactly
    const almostDone = detectActiveBlock(day, settings, nowExtFor("11:41"));
    expect(almostDone.remainingMinutes).toBe(1);
  });
});

describe("TEST 7: cross-midnight schedule 07:00 ~ 02:00 next day", () => {
  it("an event spanning midnight (23:30~01:00) resolves correctly", () => {
    const day = dayWith([
      { id: "e1", title: "야간", start: "23:30", end: "01:00", color: "#9B7FE0", evaluation: null },
    ]);
    // 23:45 falls inside the event
    const active = detectActiveBlock(day, settings, nowExtFor("23:45"));
    expect(active.kind).toBe("event");
    expect(active.remainingMinutes).toBe(75); // until 01:00 (extended) => 75 min

    // 00:30 (the "next day" side) should also fall inside the same event
    const active2 = detectActiveBlock(day, settings, nowExtFor("00:30"));
    expect(active2.kind).toBe("event");
    expect(active2.remainingMinutes).toBe(30);
  });

  it("rest block correctly spans from schedule end back before midnight", () => {
    const day = dayWith([
      { id: "e1", title: "저녁", start: "20:00", end: "21:00", color: "#F09AC4", evaluation: null },
    ]);
    // Nothing scheduled from 21:00 to the 02:00 end -> rest until end of timetable
    const active = detectActiveBlock(day, settings, nowExtFor("01:00"));
    expect(active.kind).toBe("rest");
    expect(active.remainingMinutes).toBe(60); // 01:00 -> 02:00
  });
});

describe("TEST 9 (data half): overlapping color + progress is a rendering concern, but remaining-time math must stay correct regardless of event color", () => {
  it("color field does not affect timer math", () => {
    const day = dayWith([
      { id: "e1", title: "일", start: "10:30", end: "12:15", color: "#000000", evaluation: null },
    ]);
    const active = detectActiveBlock(day, settings, nowExtFor("11:00"));
    expect(active.remainingMinutes).toBe(75);
  });
});

describe("TEST 10: 2 hours 30 minutes remaining -> MAIN 30min remainder + two full hours queued", () => {
  it("computeTimerCircles(150)", () => {
    const circles = computeTimerCircles(150);
    expect(circles.bigFraction).toBe(30 / 60);
    expect(circles.smallFractions).toEqual([1, 1]);
  });

  it("wired through an actual event 09:00~11:30 checked at 09:00", () => {
    const day = dayWith([
      { id: "e1", title: "긴일정", start: "09:00", end: "11:30", color: "#5B9BD5", evaluation: null },
    ]);
    const active = detectActiveBlock(day, settings, nowExtFor("09:00"));
    expect(active.remainingMinutes).toBe(150);
    const circles = computeTimerCircles(active.remainingMinutes);
    expect(circles.bigFraction).toBe(30 / 60);
    expect(circles.smallFractions).toEqual([1, 1]);
  });
});

describe("last-event-then-nothing -> rest until timetable end", () => {
  it("uses schedule end (extended, next-day 02:00) as the rest boundary", () => {
    const day = dayWith([
      { id: "e1", title: "마지막", start: "22:00", end: "23:00", color: "#F45C5C", evaluation: null },
    ]);
    const active = detectActiveBlock(day, settings, nowExtFor("23:30"));
    expect(active.kind).toBe("rest");
    // schedule end is 02:00 next day => extended 1560; now(23:30)=1410(extended) => remaining 150
    expect(active.remainingMinutes).toBe(150);
  });
});

describe("excluded events", () => {
  it("the timer ignores an excluded event — its time reads as a rest gap", () => {
    const day = dayWith([
      { id: "x", title: "제외", start: "10:00", end: "11:00", color: "", evaluation: null, excluded: true },
    ]);
    const active = detectActiveBlock(day, settings, nowExtFor("10:30"));
    expect(active.kind).toBe("rest");
  });
});
