import { describe, it, expect, beforeEach } from "vitest";
import { DataStore, LocalStorageAdapter, type StorageAdapter } from "../utils/storage";
import { createEmptyDayData } from "../types";

describe("DataStore + LocalStorageAdapter", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("returns an empty day for a date with no saved data", () => {
    const store = new DataStore(new LocalStorageAdapter());
    const day = store.getDay("2026-01-01");
    expect(day).toEqual(createEmptyDayData("2026-01-01"));
  });

  it("keeps each date's data fully independent (TEST 8)", () => {
    const store = new DataStore(new LocalStorageAdapter());
    const aug14 = store.getDay("2026-08-14");
    aug14.big3 = ["운동", "", ""];
    store.saveDay(aug14);

    const aug15 = store.getDay("2026-08-15");
    expect(aug15.big3).toEqual(["", "", ""]); // untouched by aug14's write

    aug15.big3 = ["다른 일", "", ""];
    store.saveDay(aug15);

    // Re-fetch both — each keeps its own data.
    expect(store.getDay("2026-08-14").big3).toEqual(["운동", "", ""]);
    expect(store.getDay("2026-08-15").big3).toEqual(["다른 일", "", ""]);
  });

  it("persists through a fresh DataStore instance (simulated page reload)", () => {
    const store1 = new DataStore(new LocalStorageAdapter());
    const day = store1.getDay("2026-08-14");
    day.big3 = ["장보기", "", ""];
    store1.saveDay(day);

    // A brand new instance (as if the page reloaded and JS re-initialized)
    // must read the same data back from the same underlying storage.
    const store2 = new DataStore(new LocalStorageAdapter());
    expect(store2.getDay("2026-08-14").big3).toEqual(["장보기", "", ""]);
  });

  it("global settings persist independently of per-day data", () => {
    const store = new DataStore(new LocalStorageAdapter());
    store.saveGlobalSettings({
      defaultTimetableSettings: { startTime: "06:00", endTime: "23:00" },
      redIntensity: 50,
      eventColorIntensity: 50,
      grayIntensity: 50,
      showDialNumbers: true,
      use24Hour: true,
      showMemo: true,
      elapsedBlur: true,
      showSeconds: false,
      ringWhite: true,
      ringQuarters: false,
      showGrayMinutes: true,
    });
    const store2 = new DataStore(new LocalStorageAdapter());
    expect(store2.getGlobalSettings().defaultTimetableSettings).toEqual({
      startTime: "06:00",
      endTime: "23:00",
    });
  });

  it("degrades gracefully when the adapter holds corrupted JSON", () => {
    const badAdapter: StorageAdapter = {
      getItem: () => "{not valid json",
      setItem: () => {},
      removeItem: () => {},
      keys: () => [],
    };
    const store = new DataStore(badAdapter);
    expect(store.getDay("2026-08-14")).toEqual(createEmptyDayData("2026-08-14"));
    expect(store.getGlobalSettings().defaultTimetableSettings.startTime).toBe("06:00");
  });

  it("works against any StorageAdapter implementation, not just LocalStorage (future backend swap)", () => {
    const memory = new Map<string, string>();
    const inMemoryAdapter: StorageAdapter = {
      getItem: (k) => memory.get(k) ?? null,
      setItem: (k, v) => {
        memory.set(k, v);
      },
      removeItem: (k) => {
        memory.delete(k);
      },
      keys: () => [...memory.keys()],
    };
    const store = new DataStore(inMemoryAdapter);
    const day = store.getDay("2026-08-14");
    day.big3 = ["A", "B", "C"];
    store.saveDay(day);
    expect(store.getDay("2026-08-14").big3).toEqual(["A", "B", "C"]);
    // LocalStorage itself was never touched.
    expect(localStorage.getItem("dtb:day:2026-08-14")).toBeNull();
  });

  it("[기본적용]: past saved days keep the old default; today, future and unsaved days don't get pinned", () => {
    const store = new DataStore(new LocalStorageAdapter());
    const old = { startTime: "06:00", endTime: "00:00" };
    const own = { startTime: "09:00", endTime: "18:00" };
    store.saveDay(store.getDay("2026-12-01"));
    store.saveDay({ ...store.getDay("2026-12-02"), timetableSettings: own });
    store.saveDay(store.getDay("2026-12-09"));
    store.saveDay(store.getDay("2026-12-10"));

    store.pinDefaultOnDaysBefore("2026-12-09", old);

    expect(store.getDay("2026-12-01").timetableSettings).toEqual(old);
    expect(store.getDay("2026-12-02").timetableSettings).toEqual(own);
    expect(store.getDay("2026-12-09").timetableSettings).toBeNull();
    expect(store.getDay("2026-12-10").timetableSettings).toBeNull();
    expect(localStorage.getItem("dtb:day:2026-11-30")).toBeNull();
  });
});

describe("smallThings normalization (legacy/malformed saved data)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  function rawAdapterFor(json: unknown): StorageAdapter {
    return {
      getItem: () => JSON.stringify(json),
      setItem: () => {},
      removeItem: () => {},
      keys: () => [],
    };
  }

  it("falls back to 8 empty slots when smallThings isn't an array at all (e.g. an old object-keyed shape)", () => {
    const store = new DataStore(
      rawAdapterFor({ date: "2026-08-14", big3: ["", "", ""], events: [], smallThings: { "0": "old", "1": "text" } })
    );
    const day = store.getDay("2026-08-14");
    expect(day.smallThings).toEqual(createEmptyDayData("2026-08-14").smallThings);
  });

  it("coerces individual non-string entries to '' while preserving every real string in its original position, padded up to 8", () => {
    const store = new DataStore(
      rawAdapterFor({
        date: "2026-08-14",
        big3: ["", "", ""],
        events: [],
        smallThings: ["real text", null, 5, { text: "obj" }, "another"],
      })
    );
    const day = store.getDay("2026-08-14");
    expect(day.smallThings).toEqual(["real text", "", "", "", "another", "", "", ""]);
  });

  it("leaves a saved array with 8 real values untouched", () => {
    const saved = ["1", "2", "3", "4", "5", "6", "7", "8"];
    const store = new DataStore(
      rawAdapterFor({ date: "2026-08-14", big3: ["", "", ""], events: [], smallThings: saved })
    );
    expect(store.getDay("2026-08-14").smallThings).toEqual(saved);
  });
});

