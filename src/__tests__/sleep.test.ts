import { describe, it, expect } from "vitest";
import { ampmOf, sleepHours } from "../utils/sleep";
import { DataStore, LocalStorageAdapter } from "../utils/storage";

describe("sleep formatting", () => {
  it("writes times as 8AM / 11PM / 7:30AM", () => {
    expect(ampmOf(480)).toBe("8AM");
    expect(ampmOf(23 * 60)).toBe("11PM");
    expect(ampmOf(450)).toBe("7:30AM");
    expect(ampmOf(0)).toBe("12AM");
    expect(ampmOf(12 * 60 + 15)).toBe("12:15PM");
    expect(ampmOf(1440 + 90)).toBe("1:30AM");
  });
});

describe("sleepHours", () => {
  it("shows hours to one decimal place", () => {
    expect(sleepHours(390)).toBe("6.5");
    expect(sleepHours(420)).toBe("7");
    expect(sleepHours(437)).toBe("7.3");
  });
});

describe("saved nights", () => {
  it("round-trip through the store, dropping malformed ones", () => {
    localStorage.clear();
    const store = new DataStore(new LocalStorageAdapter());
    expect(store.getSleeps()).toEqual({});
    store.saveSleeps({ "2026-10-13": { bed: -60, wake: 450 } });
    expect(store.getSleeps()).toEqual({ "2026-10-13": { bed: -60, wake: 450 } });
    localStorage.setItem("dtb:sleep", JSON.stringify({ a: { bed: 10, wake: 5 }, b: "x", c: { bed: 0, wake: 60 } }));
    expect(store.getSleeps()).toEqual({ c: { bed: 0, wake: 60 } });
  });
});
