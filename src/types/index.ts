export type Evaluation = "circle" | "x" | null;

export interface TimetableSettings {
  startTime: string; // "07:00"
  endTime: string; // "02:00" (interpreted as next day if < startTime)
}

export interface EventItem {
  id: string;
  title: string;
  start: string; // "HH:mm", minute resolution
  end: string; // "HH:mm", minute resolution
  color: string;
  evaluation: Evaluation;
  /** Minutes of rest built into the tail end of this event (0 by default).
   * Optional so events saved before this feature existed still load fine —
   * always read via getRestMinutes() rather than this field directly. */
  restMinutes?: number;
  /** Marked as one of today's BIG 3 — the Memo panel's BIG 3 slots are
   * always derived from events with this flag (sorted by start time, up
   * to 3), never typed in directly. */
  isBig?: boolean;
  /** Excluded from the "모든 일정" (all schedule) totals — its Time Box
   * cell renders the same gray as REST/the panel background, and its
   * duration is subtracted entirely from both the remaining-time figure
   * and the day's total, as if this slot doesn't exist for that count. */
  excluded?: boolean;
  /** The title's text color (hex). Unset = the default color. */
  textColor?: string;
  /** A tag (the editor's 태그 field): shown as a small box on the
   * event's top-left edge in the Time Box. Unset = no tag. */
  tag?: string;
}

export interface DayData {
  date: string; // "YYYY-MM-DD"
  big3: [string, string, string];
  smallThings: string[];
  timetableSettings: TimetableSettings | null; // null = use global default
  events: EventItem[];
  /** The main panel's MEMO box text (see MemoBox). Optional: older saved
   * days don't have it (and a few saved it as a list of lines). */
  memo?: string;
  /** The main panel's BIG 3 box: three lines typed in by hand (see
   * Big3Box). Separate from `big3`, which is still derived from events. */
  big3Notes?: string[];
  /** The free note right of the timer's clock (App.tsx). */
  note?: string;
}

/** A Full Calendar date-only event — completely separate from Time Box's
 * EventItem (see App.tsx's centerMode / FullCalendar). No time-of-day
 * concept at all: single-day events have startDate === endDate,
 * multi-day events have startDate < endDate. Never gets startTime,
 * endTime, REST, evaluation, isBig, or any timer-related field. */
export interface DateEvent {
  id: string;
  title: string;
  startDate: string; // "YYYY-MM-DD"
  endDate: string; // "YYYY-MM-DD"
  color: string;
}

export interface GlobalSettings {
  /** The Time Box start/end time for every day that hasn't set its own
   * (DayData.timetableSettings) — changed only via the settings popup's
   * [기본적용] button. */
  defaultTimetableSettings: TimetableSettings;
  /** 0-100 sliders in the Time Box settings popup; 50 = today's default
   * look for all three. Applied via utils/colorIntensity.ts. */
  redIntensity: number;
  eventColorIntensity: number;
  /** Scales var(--color-gray-event) — the Time Box's elapsed-time
   * overlay/REST fill color, ALSO used as Panel B's own background while
   * in Timer mode (see App.css .app-timer-mode) so the two always match
   * exactly, by construction, with no separate color to keep in sync. */
  grayIntensity: number;
  /** Toggle in the Time Box settings popup ("숫자 on/off"): whether the
   * main timer dial shows its 0/5/10.../55 minute numbers (default on).
   * See TimerDial.tsx's showLabels prop. */
  showDialNumbers: boolean;
  /** Toggle in the Time Box settings popup ("24H"/"12H"): whether the Time
   * Box's hour labels and current-time clock use a 24-hour clock
   * (default) or a 12-hour one. */
  use24Hour: boolean;
  /** Toggle in the Time Box settings popup ("MEMO on/off"): whether the
   * timer panel shows its bottom-left MEMO box (default on). */
  showMemo: boolean;
  /** Toggle in the Time Box settings popup ("블러 on/off"): whether today's
   * elapsed part of the Time Box is frosted glass (on, default) or the
   * plain gray layer (off). */
  elapsedBlur: boolean;
  /** Toggle in the Time Box settings popup ("초 on/off"): whether the main
   * timer's big countdown shows seconds ("40:02", on) or whole minutes
   * only ("41", off — default). */
  showSeconds: boolean;
  /** Toggle in the Time Box settings popup ("링 안 흰색/투명"): whether the
   * timer ring's middle is white (default) or shows the panel through. */
  ringWhite: boolean;
  /** Toggle in the Time Box settings popup ("링 4등분 on/off"): with the
   * minute numbers off, whether the ring still shows its 12/3/6/9
   * o'clock ticks (default off). */
  ringQuarters: boolean;
  /** Toggle in the Time Box settings popup ("회색 숫자 on/off"): whether
   * the timer ring's gray part shows its minutes (default on). */
  showGrayMinutes: boolean;
}

export const DEFAULT_TIMETABLE_SETTINGS: TimetableSettings = {
  startTime: "06:00",
  endTime: "00:00",
};

/** Default position (50) for the Time Box red/event-color intensity
 * sliders — reproduces today's base colors exactly. */
export const DEFAULT_INTENSITY = 50;

/** Small Things is always exactly this many slots — 4 rows of 2 columns,
 * fixed, never grows/shrinks with typing (see MemoPanel.tsx). */
export const DEFAULT_SMALL_THINGS_COUNT = 8;

export function createEmptyDayData(date: string): DayData {
  return {
    date,
    big3: ["", "", ""],
    smallThings: Array(DEFAULT_SMALL_THINGS_COUNT).fill(""),
    timetableSettings: null,
    events: [],
  };
}

export const PRESET_COLORS: { name: string; value: string }[] = [
  { name: "pink", value: "#EAC9DD" },
  { name: "yellow", value: "#EFE4B0" },
  { name: "mint", value: "#B7E1C8" },
  { name: "blue", value: "#C0DEEF" },
  { name: "lavender", value: "#D0D3F2" },
  { name: "taupe", value: "#DBD0C6" },
  { name: "white", value: "#FFFFFF" },
  { name: "gray", value: "#B0B0B0" }, // same gray as REST
];

/** The 6 tunable pastel colors (white/gray are excluded from the Time Box
 * "event colors" intensity slider — they're neutral, not part of the
 * palette that slider scales). */
export const TUNABLE_COLOR_NAMES = ["pink", "yellow", "mint", "blue", "lavender", "taupe"];

/** Base hex for the Time Box's red (elapsed gauge / active timer / BIG
 * highlight) at intensity 50 — matches --color-red in index.css. */
export const BASE_RED = "#F45C5C";

/** Base hex for the Time Box's gray (elapsed-gauge overlay / REST fill /
 * Panel B's own Timer-mode background) at intensity 50 — matches
 * --color-gray-event in index.css. */
export const BASE_GRAY = "#B0B0B0";

/**
 * Detection result for the "current block" that drives the B timer.
 */
export interface ActiveBlock {
  kind: "event" | "rest" | "none";
  title: string;
  color: string;
  /** remaining minutes from "now" until block end */
  remainingMinutes: number;
  /** total minutes in this block (for reference / not strictly required) */
  totalMinutes: number;
  /** True only for kind:"event", when that event is marked BIG — shown as
   * a small tag under the remaining-time label in the main timer. */
  isBig?: boolean;
  /** The underlying EventItem's own id, only for kind:"event" — lets the
   * main timer's double-click-to-rename feature (see TimeTimer.tsx) know
   * which event in day.events to update. Absent for "rest"/"none". */
  id?: string;
}
