import { describe, it, expect } from "vitest";
import type { EventItem, TimetableSettings } from "../types";
import { hasOverlap, deriveBig3, bigEventOrder, distinctBigCount, saveWithBigGroup } from "../utils/events";
import { getExtendedRange, toExtendedMinutes } from "../utils/time";

const settings: TimetableSettings = { startTime: "07:00", endTime: "02:00" };
const range = getExtendedRange(settings);
const ext = (hhmm: string) => toExtendedMinutes(hhmm, range.start);

const existing: EventItem[] = [
  { id: "a", title: "A", start: "10:00", end: "11:00", color: "#fff", evaluation: null },
  { id: "b", title: "B (crosses midnight)", start: "23:30", end: "01:00", color: "#fff", evaluation: null },
];

describe("hasOverlap", () => {
  it("detects a simple overlap", () => {
    expect(hasOverlap(existing, settings, ext("10:30"), ext("11:30"))).toBe(true);
  });

  it("allows adjacent (touching) events", () => {
    expect(hasOverlap(existing, settings, ext("11:00"), ext("12:00"))).toBe(false);
  });

  it("allows non-overlapping events", () => {
    expect(hasOverlap(existing, settings, ext("12:00"), ext("13:00"))).toBe(false);
  });

  it("excludes the event being edited from its own overlap check", () => {
    expect(hasOverlap(existing, settings, ext("10:15"), ext("10:45"), "a")).toBe(false);
  });

  it("detects overlap against a cross-midnight event", () => {
    // 00:15 next-day falls inside B (23:30~01:00)
    expect(hasOverlap(existing, settings, ext("00:00"), ext("00:30"))).toBe(true);
  });

  it("does not false-positive just before the cross-midnight event starts", () => {
    expect(hasOverlap(existing, settings, ext("22:30"), ext("23:30"))).toBe(false);
  });
});

describe("deriveBig3", () => {
  const mk = (id: string, title: string, start: string, isBig: boolean): EventItem => ({
    id,
    title,
    start,
    end: "00:00",
    color: "#fff",
    evaluation: null,
    isBig,
  });

  it("returns three empty strings when nothing is marked BIG", () => {
    expect(deriveBig3([mk("a", "A", "10:00", false)])).toEqual(["", "", ""]);
  });

  it("pulls titles only from BIG-marked events, in start-time order", () => {
    const events = [
      mk("a", "오후 미팅", "14:00", true),
      mk("b", "아침 운동", "07:00", true),
      mk("c", "안 중요함", "08:00", false),
    ];
    expect(deriveBig3(events)).toEqual(["아침 운동", "오후 미팅", ""]);
  });

  it("caps at 3 even when more events are marked BIG", () => {
    const events = [
      mk("a", "D", "16:00", true),
      mk("b", "A", "07:00", true),
      mk("c", "C", "12:00", true),
      mk("d", "B", "09:00", true),
    ];
    expect(deriveBig3(events)).toEqual(["A", "B", "C"]);
  });
});

describe("BIG items grouped by title", () => {
  const ev = (id: string, title: string, start: string, isBig = false): EventItem => ({
    id, title, start, end: start.replace(/:00$/, ":30"), color: "", evaluation: null, isBig,
  });

  it("same-titled BIG events are one BIG item (one slot, one number)", () => {
    const events = [ev("a", "계획", "10:00", true), ev("b", "계획", "11:00", true), ev("c", "운동", "12:00", true)];
    expect(deriveBig3(events)).toEqual(["계획", "운동", ""]);
    const order = bigEventOrder(events);
    expect(order.get("a")).toBe(1);
    expect(order.get("b")).toBe(1);
    expect(order.get("c")).toBe(2);
    expect(distinctBigCount(events)).toBe(2);
  });

  it("toggling BIG on one event turns it on/off for every same-titled event", () => {
    const events = [ev("a", "계획", "10:00"), ev("b", "계획", "11:00"), ev("c", "운동", "12:00")];
    const on = saveWithBigGroup(events, { ...events[0], isBig: true }, events[0]);
    expect(on.map((e) => !!e.isBig)).toEqual([true, true, false]);
    const off = saveWithBigGroup(on, { ...on[1], isBig: false }, on[1]);
    expect(off.map((e) => !!e.isBig)).toEqual([false, false, false]);
  });

  it("a new event titled like an existing BIG item becomes BIG too", () => {
    const events = [ev("a", "계획", "10:00", true)];
    const out = saveWithBigGroup(events, ev("n", "계획", "13:00"));
    expect(out.find((e) => e.id === "n")!.isBig).toBe(true);
  });

  it("renaming an event out of a BIG group drops its BIG (no new BIG item)", () => {
    const events = [ev("a", "계획", "10:00", true), ev("b", "계획", "13:00", true)];
    const out = saveWithBigGroup(events, { ...events[1], title: "산책" }, events[1]);
    expect(out.map((e) => !!e.isBig)).toEqual([true, false]);
    expect(distinctBigCount(out)).toBe(1);
  });

  it("renaming out of a BIG group into another BIG item's title joins that item", () => {
    const events = [ev("a", "계획", "10:00", true), ev("b", "계획", "13:00", true), ev("c", "운동", "15:00", true)];
    const out = saveWithBigGroup(events, { ...events[1], title: "운동" }, events[1]);
    expect(out.find((e) => e.id === "b")!.isBig).toBe(true);
    expect(distinctBigCount(out)).toBe(2);
  });

  it("renaming a lone BIG event keeps it BIG", () => {
    const events = [ev("a", "계획", "10:00", true)];
    const out = saveWithBigGroup(events, { ...events[0], title: "기획" }, events[0]);
    expect(out[0].isBig).toBe(true);
  });

  it("untitled events are never grouped", () => {
    const events = [ev("a", "", "10:00", true), ev("b", "", "11:00", true)];
    expect(distinctBigCount(events)).toBe(2);
  });
});

describe("BIG order follows the day's time order", () => {
  const ev = (id: string, start: string): EventItem => ({
    id, title: id, start, end: start, color: "", evaluation: null, isBig: true,
  });

  it("an item past midnight comes after the evening ones, not first", () => {
    const events = [ev("late", "00:30"), ev("morning", "08:00"), ev("evening", "22:00")];
    expect(deriveBig3(events, "06:00")).toEqual(["morning", "evening", "late"]);
    const order = bigEventOrder(events, "06:00");
    expect(order.get("morning")).toBe(1);
    expect(order.get("evening")).toBe(2);
    expect(order.get("late")).toBe(3);
  });
});

describe("nextEvaluation (no more '-')", () => {
  it("toggles x ↔ v, treating unevaluated as x", async () => {
    const { nextEvaluation } = await import("../utils/events");
    expect(nextEvaluation(null)).toBe("circle");
    expect(nextEvaluation("x")).toBe("circle");
    expect(nextEvaluation("circle")).toBe("x");
  });
});
