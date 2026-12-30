import { describe, it, expect } from "vitest";
import {
  parseHHmm,
  formatHHmm,
  formatClock12,
  hourLabel12,
  getExtendedRange,
  toExtendedMinutes,
  snapMinutes,
} from "../utils/time";

describe("time.ts", () => {
  it("parses and formats HH:mm", () => {
    expect(parseHHmm("07:00")).toBe(420);
    expect(parseHHmm("11:45")).toBe(705);
    expect(formatHHmm(420)).toBe("07:00");
    expect(formatHHmm(705)).toBe("11:45");
  });

  it("computes extended range for a cross-midnight timetable (TEST 7)", () => {
    const range = getExtendedRange({ startTime: "07:00", endTime: "02:00" });
    expect(range.start).toBe(420); // 07:00
    expect(range.end).toBe(1560); // 02:00 next day = 26:00
  });

  it("does NOT extend a same-day range", () => {
    const range = getExtendedRange({ startTime: "07:00", endTime: "22:00" });
    expect(range.start).toBe(420);
    expect(range.end).toBe(1320);
  });

  it("maps clock times into extended-minute space across midnight", () => {
    const range = getExtendedRange({ startTime: "07:00", endTime: "02:00" });
    // 23:30 is same-day relative to a 07:00 start -> stays as-is
    expect(toExtendedMinutes("23:30", range.start)).toBe(23 * 60 + 30);
    // 01:00 is "the next day" portion -> +1440
    expect(toExtendedMinutes("01:00", range.start)).toBe(60 + 1440);
    // 07:00 itself (the start) stays as-is
    expect(toExtendedMinutes("07:00", range.start)).toBe(420);
  });

  it("snaps to 15-minute steps", () => {
    expect(snapMinutes(607, 15)).toBe(600);
    expect(snapMinutes(608, 15)).toBe(615);
  });
});

describe("12-hour clock helpers", () => {
  it("hourLabel12 drops the leading zero and wraps past noon", () => {
    expect(hourLabel12("08")).toBe("8");
    expect(hourLabel12("12")).toBe("12");
    expect(hourLabel12("13")).toBe("1");
    expect(hourLabel12("00")).toBe("12");
  });

  it("formatClock12 splits into time + AM/PM", () => {
    expect(formatClock12(0)).toEqual({ time: "12:00", ampm: "AM" });
    expect(formatClock12(9 * 60 + 5)).toEqual({ time: "9:05", ampm: "AM" });
    expect(formatClock12(12 * 60 + 30)).toEqual({ time: "12:30", ampm: "PM" });
    expect(formatClock12(13 * 60 + 30)).toEqual({ time: "1:30", ampm: "PM" });
  });
});
