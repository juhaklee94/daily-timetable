import type { DayData, GlobalSettings, DateEvent, TimetableSettings } from "../types";
import type { SleepSpan } from "./sleep";
import { markChanged } from "./cloudSync";
import {
  DEFAULT_TIMETABLE_SETTINGS,
  DEFAULT_INTENSITY,
  DEFAULT_SMALL_THINGS_COUNT,
  createEmptyDayData,
} from "../types";

const DAY_KEY_PREFIX = "dtb:day:";
const GLOBAL_SETTINGS_KEY = "dtb:globalSettings";
// A single flat array under one key — NOT per-day like DayData — since a
// multi-day DateEvent doesn't belong to any one date. Deliberately its
// own key, isolated from DAY_KEY_PREFIX/Time Box data entirely (see
// App.tsx's centerMode / FullCalendar for why these must never sync).
const DATE_EVENTS_KEY = "dtb:dateEvents";
// 수면 nights, set by hand in the calendar's sleep tracker — one map
// (wake-up date -> SleepSpan) under its own key, apart from Time Box data.
const SLEEP_KEY = "dtb:sleep";
// Up to two target hours picked on the sleep tracker's hour labels (in
// hours from the wake-up day's midnight, like SleepSpan).
const SLEEP_GOALS_KEY = "dtb:sleepGoals";

/** `smallThings` must always be a plain array of strings. Malformed or
 * legacy saved data (not an array, or containing non-string entries)
 * degrades to a normal empty slot rather than breaking the render.
 * Padding to DEFAULT_SMALL_THINGS_COUNT here keeps the array itself in
 * sync with the UI's fixed 8-slot rule, though MemoPanel also guards
 * this independently at render time. */
function normalizeSmallThings(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value) || value.length === 0) return fallback;
  const cleaned = value.map((v) => (typeof v === "string" ? v : ""));
  while (cleaned.length < DEFAULT_SMALL_THINGS_COUNT) cleaned.push("");
  return cleaned;
}

/** Malformed/legacy entries are dropped rather than half-repaired — a
 * DateEvent missing a required field isn't something we can safely guess
 * at, unlike smallThings' simple string-slot padding above. */
function isValidDateEvent(v: unknown): v is DateEvent {
  if (!v || typeof v !== "object") return false;
  const e = v as Record<string, unknown>;
  return (
    typeof e.id === "string" &&
    typeof e.title === "string" &&
    typeof e.startDate === "string" &&
    typeof e.endDate === "string" &&
    typeof e.color === "string"
  );
}

/**
 * Low-level key/value contract. Anything that can store and retrieve a
 * string by key can act as a storage adapter — swap `LocalStorageAdapter`
 * for a `SupabaseAdapter`, `FirebaseAdapter`, or `ApiAdapter` later without
 * touching any UI component, since components only ever talk to
 * `DataStore` (below), never to an adapter or to `window.localStorage`
 * directly.
 *
 * The interface is intentionally synchronous today (LocalStorage is
 * synchronous). A future async backend (REST API, Supabase, Firebase) can
 * still implement this same shape by keeping an in-memory cache that is
 * hydrated asynchronously, or `DataStore` can be extended with async
 * variants of its methods — either way, this file is the only place that
 * needs to change.
 */
export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  keys(): string[];
}

/** Default adapter: the browser's LocalStorage. */
export class LocalStorageAdapter implements StorageAdapter {
  getItem(key: string): string | null {
    return window.localStorage.getItem(key);
  }

  setItem(key: string, value: string): void {
    window.localStorage.setItem(key, value);
  }

  removeItem(key: string): void {
    window.localStorage.removeItem(key);
  }

  keys(): string[] {
    return Object.keys(window.localStorage);
  }
}

/** LocalStorage, with every change also saved to the cloud (cloudSync). */
export class SyncedLocalStorageAdapter extends LocalStorageAdapter {
  setItem(key: string, value: string): void {
    super.setItem(key, value);
    markChanged(key);
  }

  removeItem(key: string): void {
    super.removeItem(key);
    markChanged(key);
  }
}

/**
 * Application-level data access. This is the ONLY thing UI components and
 * hooks should import — never a StorageAdapter or `localStorage` directly.
 * It owns the key naming scheme and JSON (de)serialization, and delegates
 * the actual byte storage to whichever StorageAdapter it was built with.
 */
export class DataStore {
  private adapter: StorageAdapter;

  constructor(adapter: StorageAdapter) {
    this.adapter = adapter;
  }

  getDay(date: string): DayData {
    const empty = createEmptyDayData(date);
    try {
      const raw = this.adapter.getItem(DAY_KEY_PREFIX + date);
      if (!raw) return empty;
      const parsed = JSON.parse(raw) as Partial<DayData>;
      return {
        ...empty,
        ...parsed,
        big3:
          parsed.big3 && parsed.big3.length === 3
            ? (parsed.big3 as [string, string, string])
            : empty.big3,
        smallThings: normalizeSmallThings(parsed.smallThings, empty.smallThings),
        // The "-" (triangle) evaluation was dropped — a saved one reads as x.
        events: (parsed.events ?? []).map((e) =>
          (e.evaluation as string) === "triangle" ? { ...e, evaluation: "x" as const } : e
        ),
        // The MEMO used to be six separate lines — join a saved list.
        memo: Array.isArray(parsed.memo)
          ? (parsed.memo as unknown[]).filter((l) => typeof l === "string" && l !== "").join("\n")
          : typeof parsed.memo === "string"
            ? parsed.memo
            : undefined,
      };
    } catch {
      return empty;
    }
  }

  saveDay(day: DayData): void {
    this.adapter.setItem(DAY_KEY_PREFIX + day.date, JSON.stringify(day));
  }

  /** [기본적용]: every saved day before `date` that still follows the
   * default gets `settings` (the old default) as its own, so changing the
   * default leaves past records as they were. */
  pinDefaultOnDaysBefore(date: string, settings: TimetableSettings): void {
    for (const key of this.adapter.keys()) {
      if (!key.startsWith(DAY_KEY_PREFIX)) continue;
      const iso = key.slice(DAY_KEY_PREFIX.length);
      if (iso >= date) continue;
      const day = this.getDay(iso);
      if (day.timetableSettings) continue;
      this.saveDay({ ...day, timetableSettings: settings });
    }
  }

  /** Every event tag used on any saved day, once each — the latest day's
   * first (the tag field's suggestions, see EventEditor). */
  getGlobalSettings(): GlobalSettings {
    const fallback: GlobalSettings = {
      defaultTimetableSettings: DEFAULT_TIMETABLE_SETTINGS,
      redIntensity: DEFAULT_INTENSITY,
      eventColorIntensity: DEFAULT_INTENSITY,
      grayIntensity: DEFAULT_INTENSITY,
      showDialNumbers: true,
      use24Hour: true,
      showMemo: true,
      elapsedBlur: true,
      showSeconds: false,
      ringWhite: true,
      ringQuarters: false,
      showGrayMinutes: true,
    };
    try {
      const raw = this.adapter.getItem(GLOBAL_SETTINGS_KEY);
      if (!raw) return fallback;
      return { ...fallback, ...(JSON.parse(raw) as Partial<GlobalSettings>) };
    } catch {
      return fallback;
    }
  }

  saveGlobalSettings(settings: GlobalSettings): void {
    this.adapter.setItem(GLOBAL_SETTINGS_KEY, JSON.stringify(settings));
  }

  /** Full Calendar's DateEvents — entirely separate storage from
   * per-day Time Box data (see DATE_EVENTS_KEY above). */
  getDateEvents(): DateEvent[] {
    try {
      const raw = this.adapter.getItem(DATE_EVENTS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(isValidDateEvent);
    } catch {
      return [];
    }
  }

  saveDateEvents(events: DateEvent[]): void {
    this.adapter.setItem(DATE_EVENTS_KEY, JSON.stringify(events));
  }

  /** The 수면 nights, by wake-up date ("YYYY-MM-DD"); malformed entries
   * are dropped. */
  getSleeps(): Record<string, SleepSpan> {
    try {
      const raw = this.adapter.getItem(SLEEP_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (!parsed || typeof parsed !== "object") return {};
      const out: Record<string, SleepSpan> = {};
      for (const [iso, v] of Object.entries(parsed)) {
        const span = v as SleepSpan;
        if (typeof span?.bed === "number" && typeof span?.wake === "number" && span.wake > span.bed) {
          out[iso] = { bed: span.bed, wake: span.wake };
        }
      }
      return out;
    } catch {
      return {};
    }
  }

  saveSleeps(sleeps: Record<string, SleepSpan>): void {
    this.adapter.setItem(SLEEP_KEY, JSON.stringify(sleeps));
  }

  getSleepGoals(): number[] {
    try {
      const raw = this.adapter.getItem(SLEEP_GOALS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((h) => typeof h === "number").slice(0, 2) : [];
    } catch {
      return [];
    }
  }

  saveSleepGoals(goals: number[]): void {
    this.adapter.setItem(SLEEP_GOALS_KEY, JSON.stringify(goals));
  }
}

// Single shared instance used by hooks throughout the app. To move to a
// server-backed adapter later (accounts, database, cloud sync), construct
// `DataStore` with a different `StorageAdapter` implementation here — no
// other file needs to change.
export const dataStore = new DataStore(new SyncedLocalStorageAdapter());
