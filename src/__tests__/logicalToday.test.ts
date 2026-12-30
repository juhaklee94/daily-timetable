import { describe, it, expect, beforeEach } from "vitest";
import { logicalTodayISO } from "../utils/logicalToday";

const saveDay = (date: string, startTime: string, endTime: string) =>
  localStorage.setItem(
    `dtb:day:${date}`,
    JSON.stringify({ date, big3: ["", "", ""], smallThings: [], timetableSettings: { startTime, endTime }, events: [] })
  );

describe("logicalTodayISO", () => {
  beforeEach(() => localStorage.clear());

  it("keeps yesterday as today while its schedule runs past midnight", () => {
    saveDay("2026-10-08", "07:00", "02:00");
    expect(logicalTodayISO(new Date(2026, 9, 9, 0, 30))).toBe("2026-10-08");
    expect(logicalTodayISO(new Date(2026, 9, 9, 1, 59))).toBe("2026-10-08");
  });

  it("moves on to the calendar date once yesterday's end time has passed", () => {
    saveDay("2026-10-08", "07:00", "02:00");
    expect(logicalTodayISO(new Date(2026, 9, 9, 2, 0))).toBe("2026-10-09");
    expect(logicalTodayISO(new Date(2026, 9, 9, 9, 0))).toBe("2026-10-09");
  });

  it("is just the calendar date when yesterday ended by midnight", () => {
    saveDay("2026-10-08", "07:00", "23:00");
    expect(logicalTodayISO(new Date(2026, 9, 9, 0, 30))).toBe("2026-10-09");
  });
});
