import type { SleepSpan } from "../../utils/sleep";
import { SleepTracker } from "./SleepTracker";
import { logicalTodayISO } from "../../utils/logicalToday";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { DateEvent, DayData } from "../../types";
import { PRESET_COLORS } from "../../types";
import { dateToISO, isoToDate, shiftMonth } from "../../utils/time";
import { dataStore } from "../../utils/storage";
import { useRemoteChange } from "../../hooks/useRemoteChange";
import { CHECKED, parseLine } from "../MemoBox/MemoBox";
import { CalendarEventEditor } from "./CalendarEventEditor";
import { CalendarDateTitle, CalendarDayNav } from "./CalendarDateTitle";
import { calendarColor } from "./calendarColors";
import "./FullCalendar.css";

interface Props {
  viewYear: number;
  viewMonth: number; // 0-indexed
  onViewChange: (year: number, month: number) => void;
  selectedDate: string;
  onSelectDate: (date: string) => void;
  /** The day currently loaded into Timetable (`selectedDate`'s own
   * DayData) — used by the evaluation view so reading/editing that one
   * date's BIG 3 never lags behind an in-progress Timetable edit. Any
   * OTHER date's DayData is read straight from `dataStore` instead (see
   * FullCalendar.tsx's getEvalDayData). */
  day: DayData;
  /** Updates BIG 3 evaluation marks for any date, not just `selectedDate`
   * — see useDayData's updateDayByDate for why this must be used instead
   * of writing to `dataStore` directly. */
  onUpdateAnyDayData: (date: string, updater: (prev: DayData) => DayData) => void;
  dateEvents: DateEvent[];
  onAddDateEvent: (event: DateEvent) => void;
  onUpdateDateEvent: (id: string, updater: (prev: DateEvent) => DateEvent) => void;
  onDeleteDateEvent: (id: string) => void;
  /** Clicking the header's date title leaves Full Calendar mode. */
  onTitleClick: () => void;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function makeId(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/** Sunday-on-or-before `firstOfMonth` through Saturday-on-or-after the
 * month's last day — always a multiple of 7, matching macOS Calendar's
 * own month grid (leading/trailing days from adjacent months included). */
function getMonthGridDates(year: number, month: number): Date[] {
  const firstOfMonth = new Date(year, month, 1);
  const gridStart = new Date(firstOfMonth);
  gridStart.setDate(gridStart.getDate() - gridStart.getDay());

  const lastOfMonth = new Date(year, month + 1, 0);
  const gridEnd = new Date(lastOfMonth);
  gridEnd.setDate(gridEnd.getDate() + (6 - gridEnd.getDay()));

  const dates: Date[] = [];
  const cur = new Date(gridStart);
  while (cur <= gridEnd) {
    dates.push(new Date(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return dates;
}

function chunk7(dates: Date[]): Date[][] {
  const weeks: Date[][] = [];
  for (let i = 0; i < dates.length; i += 7) weeks.push(dates.slice(i, i + 7));
  return weeks;
}

interface Placement {
  event: DateEvent;
  lane: number;
  clipStart: string; // ISO, clipped to this week
  clipEnd: string;
  startCol: number; // 0-6
  endCol: number; // 0-6
}

/** Greedy lane assignment so overlapping events in the same week stack
 * into separate rows instead of colliding — good enough for typical
 * day-to-day usage, not a general interval-scheduling optimizer. */
function assignLanes(events: DateEvent[], weekStartISO: string, weekEndISO: string): Placement[] {
  const overlapping = events.filter((e) => e.startDate <= weekEndISO && e.endDate >= weekStartISO);
  const sorted = [...overlapping].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const laneEnds: string[] = []; // laneEnds[i] = clipEnd of the last event placed in lane i
  const placements: Placement[] = [];

  for (const e of sorted) {
    const clipStart = e.startDate < weekStartISO ? weekStartISO : e.startDate;
    const clipEnd = e.endDate > weekEndISO ? weekEndISO : e.endDate;
    let lane = laneEnds.findIndex((end) => end < clipStart);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(clipEnd);
    } else {
      laneEnds[lane] = clipEnd;
    }
    const startCol = (new Date(clipStart).getTime() - new Date(weekStartISO).getTime()) / 86400000;
    const endCol = (new Date(clipEnd).getTime() - new Date(weekStartISO).getTime()) / 86400000;
    placements.push({ event: e, lane, clipStart, clipEnd, startCol, endCol });
  }
  return placements;
}

export function FullCalendar({
  viewYear,
  viewMonth,
  onViewChange,
  selectedDate,
  onSelectDate,
  day,
  onUpdateAnyDayData,
  dateEvents,
  onAddDateEvent,
  onUpdateDateEvent,
  onDeleteDateEvent,
  onTitleClick,
}: Props) {
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  // Which date's bar segment the editor popover points at (a multi-week
  // event has one segment per week row) — the double-clicked segment, or
  // the date a drag-create was released on.
  const [editorAnchorISO, setEditorAnchorISO] = useState<string | null>(null);
  // PLAN (the month grid: event bars, and each day's BIG 3 items at the
  // bottom of its cell) vs SLEEP. Local state, not lifted to App — no
  // other feature needs it.
  const [calMode, setCalMode] = useState<"schedule" | "sleep">("schedule");
  // 평가: a cut-off ("…") title's full text, shown right away above it on
  // hover — in a portal, clear of the cells' overflow clipping.
  const [evalTip, setEvalTip] = useState<{ text: string; x: number; y: number; note?: boolean } | null>(null);
  const [sleeps, setSleeps] = useState(() => dataStore.getSleeps());
  const [sleepGoals, setSleepGoals] = useState(() => dataStore.getSleepGoals());
  // Edited on another device: show it.
  useRemoteChange((keys) => {
    if (keys.includes("dtb:sleep")) setSleeps(dataStore.getSleeps());
    if (keys.includes("dtb:sleepGoals")) setSleepGoals(dataStore.getSleepGoals());
  });
  // 평가 and 수면 both add the per-week (W1, W2…) column.
  // Bumped after a direct `dataStore` write (any date other than
  // `selectedDate` — see getEvalDayData/cycleEvaluation) purely to force
  // a re-render, since that write doesn't change any prop React would
  // otherwise notice on its own.
  const [, setEvalTick] = useState(0);
  // Below this rendered width, evaluation mode switches to a compact
  // presentation: the per-week "합계" label shortens (see
  // CAL_NARROW_WIDTH below) and each Big3 row drops its "①" index and
  // title text, leaving just the v/-/x badge (per request: 크기가 작아졌을
  //때 v,-,x 표시만 보이게). The Full Calendar sits in the center panel,
  // whose actual width changes live as the Time Box panel is dragged
  // (see App.tsx's resize handle) — a ResizeObserver on containerRef is
  // what makes this react to that live drag rather than only the
  // initial mount width.
  const [calWidth, setCalWidth] = useState(0);
  const liveDragEventIdRef = useRef<string | null>(null);
  const draggingRef = useRef(false);
  // The single source of truth for the in-progress drag's start/current
  // date — read synchronously from the window mousemove/mouseup handlers
  // below (a `useState` here would mean those handlers close over a
  // stale value, since the effect only re-subscribes on `onAddDateEvent`/
  // `onUpdateDateEvent` changing, not on every pixel of movement).
  const dragValueRef = useRef<{ startISO: string; currentISO: string } | null>(null);
  // A plain click's mousedown+mouseup almost never lands on the exact
  // same pixel — a trackpad "click" routinely wobbles a few pixels, and
  // when the pointer started near a cell's edge that wobble is enough to
  // cross into the NEXT day's cell. Without a minimum pixel threshold,
  // that was being read as a deliberate multi-day drag and silently
  // created a real (untitled) DateEvent spanning both days — which is
  // exactly the "gray box appears below the date I clicked" bug: an
  // invisible-looking event bar with no onContextMenu handler of its
  // own, so right-clicking it fell through to the browser's native menu.
  // `dragArmedRef` only flips to
  // true (and only then does the real event actually get created/kept
  // live-updated — see syncLiveDragEvent) once the pointer has actually
  // moved past DRAG_ARM_THRESHOLD_PX from its mousedown position.
  const dragArmedRef = useRef(false);
  const mouseDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (typeof w === "number") setCalWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The date the header's ‹ › step from — kept in step with every move of
  // the real selected date (a day-cell click, ‹ Today ›; see goToDate).
  // It doesn't drive any visible highlight of its own (the gray
  // red-outline marker is keyed off the real `selectedDate` prop).
  // It only needs to be read back
  // synchronously by changeDay()/goToday() below, so a plain ref is
  // enough — no re-render depends on its value. Re-synced whenever the
  // parent's selectedDate changes for some OTHER reason (e.g. the mini
  // calendar popup, or a 평가 day number), so it never goes stale
  // relative to what Time Box is actually showing.
  const localSelectedDateRef = useRef(selectedDate);
  useEffect(() => {
    localSelectedDateRef.current = selectedDate;
  }, [selectedDate]);

  const gridDates = getMonthGridDates(viewYear, viewMonth);
  const weeks = chunk7(gridDates);
  // "Today" as the app counts it (yesterday while its schedule runs past
  // midnight — see logicalTodayISO).
  const today = logicalTodayISO();

  // The header's arrows/Today, like a day-cell click (see goToDate), move
  // the REAL selected date via
  // onSelectDate — Time Box follows, and so does the gray "current
  // date" marker (the red outline, keyed off the real `selectedDate`
  // prop). `localSelectedDateRef` is updated alongside it purely so
  // rapid repeated clicks in the same event-loop tick compute off the
  // just-set value rather than a stale pre-click read (see
  // localSelectedDateRef's own comment) — the prop round-trip through
  // the parent is one render too slow for that.
  // The side margins (◀ ▶) step a whole month (same day, clamped to the month's length);
  // the displayed grid follows via onViewChange.
  const changeMonth = (delta: number) => {
    const nextISO = shiftMonth(localSelectedDateRef.current, delta);
    const d = isoToDate(nextISO);
    localSelectedDateRef.current = nextISO;
    onSelectDate(nextISO);
    onViewChange(d.getFullYear(), d.getMonth());
  };

  // A click on a day's cell (anywhere in it — its number, empty space or
  // its 평가 rows, but not an event bar or a mark) moves the real selected
  // date there, so the Time Box follows; the grid follows too if the day
  // is outside the shown month.
  const goToDate = (iso: string) => {
    localSelectedDateRef.current = iso;
    onSelectDate(iso);
    const d = isoToDate(iso);
    if (d.getFullYear() !== viewYear || d.getMonth() !== viewMonth) onViewChange(d.getFullYear(), d.getMonth());
  };
  // Set when a mouse-up ends an armed drag (which created an event), so
  // the click that follows it doesn't also count as a date click.
  const justDraggedRef = useRef(false);

  // ‹ › beside Today step a day at a time.
  const changeDay = (delta: number) => {
    const d = isoToDate(localSelectedDateRef.current);
    d.setDate(d.getDate() + delta);
    goToDate(dateToISO(d));
  };

  const goToday = () => {
    const iso = logicalTodayISO();
    const t = isoToDate(iso);
    localSelectedDateRef.current = iso;
    onSelectDate(iso);
    onViewChange(t.getFullYear(), t.getMonth());
  };

  // --- Drag-to-create (multi-day) -----------------------------------
  const DRAG_ARM_THRESHOLD_PX = 6;

  // Starting a NEW event (drag or double-click) while a PREVIOUS one's
  // editor is still open just closes that editor first — an untitled
  // event is a perfectly valid event (rendered as "New event", never
  // silently deleted), not an abandoned draft to clean up.
  const closeAnyOpenEditor = () => {
    setEditingEventId(null);
  };

  const onCellMouseDown = (iso: string, e: React.MouseEvent) => {
    closeAnyOpenEditor();
    draggingRef.current = true;
    dragArmedRef.current = false;
    mouseDownPosRef.current = { x: e.clientX, y: e.clientY };
    dragValueRef.current = { startISO: iso, currentISO: iso };
    liveDragEventIdRef.current = null;
    // Deliberately not creating the live event here — it's created the
    // moment the drag becomes armed (see syncLiveDragEvent / onMove
    // below), not on every plain click.
  };

  // Creates the real event the instant a drag becomes armed, then keeps
  // it live-updated to match the pointer as the drag continues — the bar
  // the user sees while dragging IS the event being created, not a
  // separate preview that only turns into an event on mouseup.
  const syncLiveDragEvent = () => {
    const d = dragValueRef.current;
    if (!d) return;
    const startDate = d.startISO < d.currentISO ? d.startISO : d.currentISO;
    const endDate = d.startISO < d.currentISO ? d.currentISO : d.startISO;
    if (liveDragEventIdRef.current == null) {
      const id = makeId();
      liveDragEventIdRef.current = id;
      onAddDateEvent({ id, title: "", startDate, endDate, color: PRESET_COLORS[0].value });
      setSelectedEventId(id);
    } else {
      onUpdateDateEvent(liveDragEventIdRef.current, (prev) => ({ ...prev, startDate, endDate }));
    }
  };

  // --- Drag-to-move ---------------------------------------------------
  // Pressing on any event's bar (selecting it) and dragging moves the
  // whole event by as many days as the pointer moved, keeping its length.
  const moveRef = useRef<{ id: string; grabISO: string; startDate: string; endDate: string } | null>(null);
  const moveArmedRef = useRef(false);

  const onBarMouseDown = (ev: DateEvent, grabISO: string, e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    closeAnyOpenEditor();
    setSelectedEventId(ev.id);
    moveArmedRef.current = false;
    mouseDownPosRef.current = { x: e.clientX, y: e.clientY };
    moveRef.current = {
      id: ev.id,
      grabISO: isoAtPoint(e.clientX, e.clientY) ?? grabISO,
      startDate: ev.startDate,
      endDate: ev.endDate,
    };
  };

  const syncMove = (iso: string) => {
    const m = moveRef.current;
    if (!m || !moveArmedRef.current) return;
    const days = Math.round((isoToDate(iso).getTime() - isoToDate(m.grabISO).getTime()) / 86400000);
    const shift = (d: string) => {
      const date = isoToDate(d);
      date.setDate(date.getDate() + days);
      return dateToISO(date);
    };
    onUpdateDateEvent(m.id, (prev) => ({ ...prev, startDate: shift(m.startDate), endDate: shift(m.endDate) }));
  };

  const onCellMouseEnter = (iso: string) => {
    if (moveRef.current) syncMove(iso);
    if (draggingRef.current && dragValueRef.current) {
      dragValueRef.current = { ...dragValueRef.current, currentISO: iso };
      if (dragArmedRef.current) {
        syncLiveDragEvent();
      }
    }
  };

  // Finds the date cell whose own geometry contains (x, y), independent
  // of whether that cell's own onMouseEnter fired for it AND independent
  // of paint/stacking order (a multi-day event bar, or the divider
  // overlay, can visually sit on top of a day cell at this point — see
  // .full-cal__day-divider below — so document.elementFromPoint would
  // often report one of THOSE instead of the day cell itself). A
  // per-cell onMouseEnter can also silently miss a cell during a fast
  // real trackpad/mouse drag (the same limitation already noted on
  // Timetable.tsx's resize-handle drag): the pointer can arrive at, or
  // leave from, a cell without the browser ever delivering an
  // enter/leave pair for it, which used to leave dragValueRef stuck on
  // a stale cell and made the created event's end (or start) land on
  // the wrong row/date. jsdom (unit tests) has no real layout, so every
  // rect here is 0×0 and this always returns null — purely an
  // enhancement layered on top of the existing onCellMouseEnter
  // tracking below, never a replacement for it.
  const isoAtPoint = (x: number, y: number): string | null => {
    const container = containerRef.current;
    if (!container) return null;
    const cells = container.querySelectorAll<HTMLElement>("[data-iso]");
    for (const cell of cells) {
      const r = cell.getBoundingClientRect();
      if (x >= r.left && x < r.right && y >= r.top && y < r.bottom) {
        return cell.dataset.iso ?? null;
      }
    }
    return null;
  };

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (moveRef.current) {
        const start = mouseDownPosRef.current;
        if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) >= DRAG_ARM_THRESHOLD_PX) {
          moveArmedRef.current = true;
        }
        const hitIso = isoAtPoint(e.clientX, e.clientY);
        if (hitIso) syncMove(hitIso);
        return;
      }
      if (!draggingRef.current || !dragValueRef.current) return;
      const start = mouseDownPosRef.current;
      if (start && !dragArmedRef.current) {
        const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
        if (dist >= DRAG_ARM_THRESHOLD_PX) {
          dragArmedRef.current = true;
        }
      }
      const hitIso = isoAtPoint(e.clientX, e.clientY);
      if (hitIso) {
        dragValueRef.current = { ...dragValueRef.current, currentISO: hitIso };
      }
      if (dragArmedRef.current) {
        syncLiveDragEvent();
      }
    };
    const onUp = (e: MouseEvent) => {
      if (moveRef.current) {
        const hitIso = isoAtPoint(e.clientX, e.clientY);
        if (hitIso) syncMove(hitIso);
        moveRef.current = null;
        moveArmedRef.current = false;
        mouseDownPosRef.current = null;
        return;
      }
      if (!draggingRef.current) return;
      draggingRef.current = false;
      const wasArmed = dragArmedRef.current;
      justDraggedRef.current = wasArmed;
      dragArmedRef.current = false;
      mouseDownPosRef.current = null;
      // One last hit-test at the exact release point — covers the case
      // where the button lifts before any move event ever lands exactly
      // there.
      if (dragValueRef.current) {
        const finalIso = isoAtPoint(e.clientX, e.clientY);
        if (finalIso) {
          dragValueRef.current = { ...dragValueRef.current, currentISO: finalIso };
        }
      }
      // A plain click (mousedown+mouseup with no real pointer movement,
      // per the arm threshold above) must NOT create an event here —
      // that's what onClick (select/deselect) is for. A genuine, armed
      // drag — even one that never leaves its starting cell — has
      // already created (and live-updated) a real event by this point,
      // via syncLiveDragEvent; opening its editor is all that's left.
      if (wasArmed) {
        syncLiveDragEvent();
      }
      const finishedId = liveDragEventIdRef.current;
      const releasedISO = dragValueRef.current?.currentISO ?? null;
      dragValueRef.current = null;
      liveDragEventIdRef.current = null;
      if (wasArmed && finishedId) {
        setSelectedEventId(finishedId);
        setEditorAnchorISO(releasedISO);
        setEditingEventId(finishedId);
      }
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [onAddDateEvent, onUpdateDateEvent]);

  // --- Selection / delete ---------------------------------------------
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!selectedEventId) return;
      const active = document.activeElement;
      const isTyping =
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        (active instanceof HTMLElement && active.isContentEditable);
      if (isTyping) return; // editing text — never delete from here
      if (e.key === "Backspace" || e.key === "Delete") {
        onDeleteDateEvent(selectedEventId);
        setSelectedEventId(null);
        setEditingEventId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedEventId, onDeleteDateEvent]);

  // 수면: Backspace / Delete removes the selected date's night — while the
  // calendar is showing, and not while typing.
  useEffect(() => {
    if (calMode !== "sleep") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Backspace" && e.key !== "Delete") return;
      if (!containerRef.current || containerRef.current.offsetParent === null) return;
      const active = document.activeElement;
      if (
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        (active instanceof HTMLElement && active.isContentEditable)
      )
        return;
      const iso = localSelectedDateRef.current;
      if (!sleeps[iso]) return;
      e.preventDefault();
      setSleep(iso, null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  // Arrow keys move the selected date: ← / → a day, ↑ / ↓ a week — while
  // the calendar is showing, and not while typing or editing an event. In
  // 수면 (one row per day) ← / → move a month and ↑ / ↓ a day instead.
  useEffect(() => {
    const STEP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    const SLEEP_STEP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 };
    const onKeyDown = (e: KeyboardEvent) => {
      const step = (calMode === "sleep" ? SLEEP_STEP : STEP)[e.key];
      if (!step || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      // Hidden (Timer mode keeps the calendar mounted, just not displayed).
      if (!containerRef.current || containerRef.current.offsetParent === null) return;
      if (editingEventId) return;
      const active = document.activeElement;
      if (
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        active instanceof HTMLSelectElement ||
        (active instanceof HTMLElement && active.isContentEditable)
      )
        return;
      e.preventDefault();
      if (calMode === "sleep" && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        changeMonth(step);
        return;
      }
      changeDay(step);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const editingEvent = editingEventId ? dateEvents.find((e) => e.id === editingEventId) ?? null : null;

  // Threshold picked to roughly match where the "합계" column (0.6fr out
  // of the week grid's ~7.6fr) gets too narrow for a "week N" label or a
  // full "① 제목 [배지]" row to stay legible on one line — not measured
  // from a live render (this session's dev server has been unreliable
  // to verify against), so treat as a starting point to nudge after
  // seeing it live.
  const CAL_NARROW_WIDTH = 620;
  const isCalNarrow = calWidth > 0 && calWidth < CAL_NARROW_WIDTH;

  // `selectedDate`'s own DayData is read from the live `day` prop (kept
  // in sync with Timetable by App itself); every other date is read
  // straight from storage, which Timetable edits already write to
  // synchronously, so this is always current without any extra plumbing.
  const getEvalDayData = (iso: string): DayData => (iso === selectedDate ? day : dataStore.getDay(iso));

  // Checks / unchecks a date's BIG line `i` — the same check as the BIG
  // box's own (see Big3Box).
  const toggleBigCheck = (iso: string, i: number) => {
    onUpdateAnyDayData(iso, (prev) => {
      const lines = [...(prev.big3Notes ?? [])];
      const { checked, text } = parseLine(lines[i] ?? "");
      lines[i] = (checked ? "" : CHECKED) + text;
      return { ...prev, big3Notes: lines };
    });
    setEvalTick((v) => v + 1);
  };

  // 수면: each day of the month with the night before it, as set by hand
  // in the tracker (dragged, see SleepTracker) — not from the Time Box.
  const sleepDays =
    calMode === "sleep"
      ? gridDates
          .filter((d) => d.getMonth() === viewMonth)
          .map((d) => ({ iso: dateToISO(d), day: d.getDate(), night: sleeps[dateToISO(d)] ?? null }))
      : [];
  const setSleep = (iso: string, night: SleepSpan | null) => {
    const next = { ...sleeps };
    if (night) next[iso] = night;
    else delete next[iso];
    setSleeps(next);
    dataStore.saveSleeps(next);
  };
  // An hour label toggles that hour as a target; a third one replaces the
  // oldest.
  const toggleSleepGoal = (hour: number) => {
    const next = sleepGoals.includes(hour) ? sleepGoals.filter((h) => h !== hour) : [...sleepGoals, hour].slice(-2);
    setSleepGoals(next);
    dataStore.saveSleepGoals(next);
  };

  // A date's BIG rows for the Big3 view: the lines typed into that day's
  // BIG box (see Big3Box) — just the filled ones, checked ones struck
  // through. `index` is the line's place in the box.
  type EvalItem = { index: number; title: string; checked: boolean };
  const evalItemsFor = (iso: string): EvalItem[] => {
    const lines = getEvalDayData(iso).big3Notes ?? [];
    return [0, 1, 2]
      .map((i): EvalItem => {
        const { checked, text } = parseLine(lines[i] ?? "");
        return { index: i, title: text, checked };
      })
      .filter((item) => item.title.trim() !== "");
  };

  return (
    <div
      className={
        "full-cal" + (isCalNarrow ? " full-cal--narrow" : "")
      }
      ref={containerRef}
    >
      {/* The white margins on either side: hovering one shows a ◀ / ▶,
       * and clicking anywhere on it goes to the previous / next month
       * (the same as the header's ‹ ›). */}
      <button type="button" className="full-cal__month-edge full-cal__month-edge--prev" onClick={() => changeMonth(-1)} aria-label="이전 달로">
        <svg viewBox="0 0 10 12" aria-hidden="true">
          <polygon points="9,0 9,12 0,6" />
        </svg>
      </button>
      <button type="button" className="full-cal__month-edge full-cal__month-edge--next" onClick={() => changeMonth(1)} aria-label="다음 달로">
        <svg viewBox="0 0 10 12" aria-hidden="true">
          <polygon points="1,0 1,12 10,6" />
        </svg>
      </button>
      <div className="full-cal__header">
        <div className="full-cal__title-group">
          <div className="full-cal__title-stack">
            <CalendarDateTitle date={selectedDate} onClick={onTitleClick} label="달력 닫기" />
            <CalendarDayNav onPrev={() => changeDay(-1)} onToday={goToday} onNext={() => changeDay(1)} />
          </div>
          {/* Two separate buttons; the current mode's is filled. */}
          <div className="full-cal__mode-group">
            {(
              [
                ["schedule", "PLAN"],
                ["sleep", "SLEEP"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                className={"full-cal__mode-toggle-btn" + (calMode === mode ? " is-active" : "")}
                aria-pressed={calMode === mode}
                onClick={() => setCalMode(mode)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {calMode === "sleep" ? (
        <SleepTracker
          days={sleepDays}
          today={today}
          selectedDate={selectedDate}
          onPick={goToDate}
          onChange={setSleep}
          goals={sleepGoals}
          onToggleGoal={toggleSleepGoal}
        />
      ) : (
        <>
          <div className="full-cal__weekdays">
            {WEEKDAYS.map((w, i) => (
              <div key={w} className={"full-cal__weekday" + (i === 0 || i === 6 ? " is-weekend" : "")}>
                {w}
              </div>
            ))}
          </div>

          <div className="full-cal__weeks">
            {weeks.map((week, wIdx) => {
              const weekStartISO = dateToISO(week[0]);
              const weekEndISO = dateToISO(week[6]);
              const placements = assignLanes(dateEvents, weekStartISO, weekEndISO);
              const maxLane = placements.reduce((m, p) => Math.max(m, p.lane), -1);
              // Always at least 1 lane row, even with zero events this week
              // (maxLane === -1). `repeat(0, 15px)` produces NO explicit lane
              // row at all, leaving only the 18px day-number row — but both
              // the drag-preview box and a freshly-created event's first bar
              // are placed at gridRow: 2, a row that then doesn't exist in
              // the explicit grid. The browser has to invent an implicit
              // row for it on the fly, and (combined with the day-number
              // row's own 18px track getting stretched to fill the
              // flex-driven container height — see .full-cal__day-bg) that
              // produced exactly the reported symptom: the drag highlight
              // renders at some fraction of the row instead of the full
              // cell, day-bg's own dividers end up misaligned with it, and
              // the grid's row sizing can be left in a visibly broken state
              // for subsequent drags too. Reserving a real lane row up front
              // means gridRow: 2 always lands on a properly sized 15px
              // explicit track.
              const laneRowCount = Math.max(maxLane + 1, 1);

              // The week <div> itself is `flex: 1` (see .full-cal__week),
              // so its actual rendered height is whatever the month grid
              // divides evenly among all visible weeks — usually taller
              // than 18px + laneRowCount*15px, especially in a week with
              // few/no events. .full-cal__day-bg and .full-cal__day-divider
              // both use `grid-row: 1 / -1` to span "every row", but that
              // only reaches the LAST EXPLICIT track — without a trailing
              // flexible row, "every row" tops out at 18+15*laneRowCount
              // and the rest of the cell's real height is just blank space
              // outside the grid's own rows, so the day's background/click
              // area and its divider line visually stop partway down the
              // cell instead of reaching its bottom edge. Adding a
              // `minmax(0, 1fr)` trailing row absorbs that remaining space
              // as a real (last) grid row, so `1 / -1` now reaches the
              // actual bottom of the rendered cell.
              return (
                <div
                  className="full-cal__week"
                  key={wIdx}
                  style={{
                    gridTemplateRows: `26px repeat(${laneRowCount}, 19px) minmax(0, 1fr)`,
                  }}
                >
                  {week.map((date, dIdx) => {
                    const iso = dateToISO(date);
                    const inMonth = date.getMonth() === viewMonth;
                    const isToday = iso === today;
                    // The gray fill marks the date actually loaded in Time
                    // Box (the real `selectedDate` prop).
                    const isRealSelectedDate = iso === selectedDate;
                    return (
                      <div
                        key={iso}
                        className={
                          "full-cal__day-bg" +
                          (inMonth ? "" : " is-outside") +
                          (isRealSelectedDate ? " is-selected-day" : "")
                          // (its red outline is drawn by its divider, below)
                        }
                        style={{ gridColumn: dIdx + 1 }}
                        data-iso={iso}
                        onMouseDown={(e) => {
                          if (calMode === "schedule") onCellMouseDown(iso, e);
                        }}
                        onMouseEnter={() => {
                          if (calMode === "schedule") onCellMouseEnter(iso);
                        }}
                        onClick={() => {
                          if (calMode === "schedule") setSelectedEventId(null);
                          if (justDraggedRef.current) {
                            justDraggedRef.current = false;
                            return;
                          }
                          goToDate(iso);
                        }}
                        onDoubleClick={() => {
                          if (calMode !== "schedule") return;
                          closeAnyOpenEditor();
                          const id = makeId();
                          onAddDateEvent({ id, title: "", startDate: iso, endDate: iso, color: PRESET_COLORS[0].value });
                          localSelectedDateRef.current = iso;
                          setSelectedEventId(id);
                          setEditorAnchorISO(iso);
                          setEditingEventId(id);
                        }}
                        onContextMenu={(e) => {
                          // No menu of our own, and no browser menu either.
                          e.preventDefault();
                          setSelectedEventId(null);
                        }}
                      >
                        <span className={"full-cal__day-num" + (isToday ? " is-today" : "")}>{date.getDate()}</span>
                        {/* The day's NOTE (the Timer view's free note): a
                          * mark at the top-left, its text above on hover. */}
                        {(() => {
                          const note = getEvalDayData(iso).note?.trim();
                          if (!note) return null;
                          return (
                            <span
                              className="full-cal__note-mark"
                              aria-label="메모"
                              onMouseEnter={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                setEvalTip({ text: note, x: rect.left + rect.width / 2, y: rect.top, note: true });
                              }}
                              onMouseLeave={() => setEvalTip(null)}
                            >
                              <svg viewBox="0 0 12 12" aria-hidden="true">
                                <rect x="1.5" y="1" width="9" height="10" rx="1.5" />
                                <path d="M4 4.5h4M4 7h4" />
                              </svg>
                            </span>
                          );
                        })()}
                      </div>
                    );
                  })}

                  {/* Each day's BIG 3 items, at the bottom of its cell —
                    * from just under this day's own last event bar, so
                    * lanes other days use (empty here) are room for them
                    * too, instead of being cut off in a short cell. */}
                  {week.map((date, dIdx) => {
                      const iso = dateToISO(date);
                      const evalRows = evalItemsFor(iso);
                      if (evalRows.length === 0) return null;
                      const lanesHere = placements.reduce(
                        (n, p) => (p.startCol <= dIdx && dIdx <= p.endCol ? Math.max(n, p.lane + 1) : n),
                        0,
                      );
                      return (
                        <div
                          className="full-cal__eval-list"
                          key={"eval-" + iso}
                          style={{ gridColumn: dIdx + 1, gridRow: `${lanesHere + 2} / -1` }}
                        >
                          {evalRows.map((ev) => (
                            <div className="full-cal__eval-row" key={ev.index}>
                              {/* Just the title — struck through once checked;
                               * clicking it toggles that. */}
                              <button
                                type="button"
                                className={
                                  "full-cal__eval-title" + (ev.checked ? " is-done" : "")
                                }
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleBigCheck(iso, ev.index);
                                }}
                                onMouseEnter={(e) => {
                                  const el = e.currentTarget;
                                  if (el.scrollWidth <= el.clientWidth) return;
                                  const rect = el.getBoundingClientRect();
                                  setEvalTip({ text: ev.title, x: rect.left + rect.width / 2, y: rect.top });
                                }}
                                onMouseLeave={() => setEvalTip(null)}
                                aria-label={`${ev.title} — ${ev.checked ? "완료" : "미완료"}`}
                              >
                                {ev.title}
                              </button>
                            </div>
                          ))}
                        </div>
                      );
                    })}

                  {placements.map((p) => (
                    <div
                      key={p.event.id}
                      data-event-id={p.event.id}
                      data-clip-start={p.clipStart}
                      data-clip-end={p.clipEnd}
                      className={
                        "full-cal__event-bar" +
                        (p.event.startDate === p.event.endDate ? " is-single-day" : "") +
                        (p.event.id === selectedEventId ? " is-selected" : "")
                      }
                      style={{
                        gridColumn: `${p.startCol + 1} / ${p.endCol + 2}`,
                        gridRow: p.lane + 2,
                        "--event-color": calendarColor(p.event.color),
                      } as React.CSSProperties}
                      onMouseDown={(e) => onBarMouseDown(p.event, p.clipStart, e)}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedEventId(p.event.id);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setSelectedEventId(p.event.id);
                        setEditorAnchorISO(p.clipStart);
                        setEditingEventId(p.event.id);
                      }}
                      onContextMenu={(e) => {
                        // Defense in depth: even if some future path ever
                        // creates an event bar the user didn't intend, right-
                        // clicking it should never fall through to the
                        // browser's own native menu.
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                    >
                      {/* The title in the event's first piece only — a
                        * piece continuing it into the next week keeps its
                        * height with a blank. */}
                      {p.clipStart === p.event.startDate ? p.event.title || "New event" : "\u00a0"}
                    </div>
                  ))}

                  {/* Column dividers, drawn last so they always paint on top
                   * of a same-row event bar's solid background (see the CSS
                   * comment on .full-cal__day-divider) — plain borders on
                   * .full-cal__day-bg itself would otherwise be erased by a
                   * later-painted event bar passing over them. */}
                  {week.map((date, dIdx) => (
                    <div
                      key={"divider-" + dateToISO(date)}
                      className={
                        "full-cal__day-divider" +
                        (dIdx === 0 ? " is-first" : "") +
                        (dateToISO(date) === selectedDate ? " is-selected" : "")
                      }
                      style={{ gridColumn: dIdx + 1 }}
                    />
                  ))}


                </div>
              );
            })}
          </div>
        </>
      )}

      {evalTip &&
        calMode === "schedule" &&
        createPortal(
          <div className={"full-cal__tip" + (evalTip.note ? " full-cal__tip--note" : "")} style={{ left: evalTip.x, top: evalTip.y }}>
            {evalTip.text}
          </div>,
          document.body
        )}

      {editingEvent && (
        <CalendarEventEditor
          event={editingEvent}
          anchorISO={editorAnchorISO}
          onChange={(patch) => onUpdateDateEvent(editingEvent.id, (prev) => ({ ...prev, ...patch }))}
          onClose={() => setEditingEventId(null)}
        />
      )}

    </div>
  );
}
