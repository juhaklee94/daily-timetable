import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { DayData, EventItem, TimetableSettings } from "../../types";
import {
  formatHHmm,
  formatMinutesDuration,
  getExtendedRange,
  hourLabel12,
  nowExtendedMinutes,
} from "../../utils/time";
import {
  hasOverlap,
  toExtendedEvents,
  bigKey,
  distinctBigCount,
  saveWithBigGroup,
} from "../../utils/events";
import {
  getSlots,
  getRows,
  computeEventSlotSpans,
  internalRestGrayStart,
  titleFontSizeForCellCount,
  type Slot,
} from "../../utils/grid";
import { getRestMinutes } from "../../utils/rest";
import { displayColor } from "../../utils/colorIntensity";
import { EventEditor } from "../EventEditor/EventEditor";
import { TagField } from "../EventEditor/TagField";
import { useUndoHistory, type UndoHistory } from "../../hooks/useUndoHistory";
import "./Timetable.css";

interface Props {
  day: DayData;
  settings: TimetableSettings;
  /** A phone held sideways — display only: this many hour rows fill the
   * table (today: the hour now in the middle; another day: its first
   * hours), a swipe scrolls to the rest, and nothing can be edited. */
  visibleHours?: number;
  onSettingsChange: (settings: TimetableSettings) => void;
  /** [기본적용] — make `settings` the default (past days with records keep theirs). */
  onApplySettingsToAll: (settings: TimetableSettings) => void;
  /** Still drives event-cell background tinting (see displayColor calls
   * below) even though its own adjustment slider was removed from the
   * Time Box settings popup per the latest request — red/gray intensity
   * are no longer user-adjustable at all, so those two props are gone. */
  eventColorIntensity: number;
  /** Time Box settings popup toggle ("숫자 on/off") — whether the main
   * timer dial shows its 0/5/10.../55 minute numbers. */
  showDialNumbers: boolean;
  onToggleDialNumbers: () => void;
  /** Time Box settings popup toggle ("24H"/"12H") for the hour labels and
   * the header's current time. */
  use24Hour: boolean;
  onToggle24Hour: () => void;
  /** "블러 on/off" — today's elapsed part as frosted glass (on) or plain
   * gray (off). Optional (tests); default on. */
  elapsedBlur?: boolean;
  onToggleElapsedBlur?: () => void;
  /** "초 on/off" — the main timer's countdown with seconds. Optional. */
  showSeconds?: boolean;
  onToggleShowSeconds?: () => void;
  /** "링 4등분 on/off" — with the numbers off, the ring's 12/3/6/9 o'clock
   * ticks. Optional; default off. */
  ringQuarters?: boolean;
  onToggleRingQuarters?: () => void;
  onDayChange: (updater: (prev: DayData) => DayData) => void;
  now: Date;
  isToday: boolean;
  isPast: boolean;
  /** True once the C panel has been resized down past the midpoint of
   * its draggable range (see App.tsx's TIMEBOX_COMPACT_THRESHOLD) — the
   * narrow "minimized" layout: event titles disappear from the grid. The header row's
   * own behavior at this width is governed by `headerCompact` below
   * (which is also true here, since this is an even narrower state). */
  compact: boolean;
  /** True once the panel is too narrow for the top row's full
   * "↩ 되돌리기" (see App.tsx's TIMEBOX_HEADER_COMPACT_WIDTH): the button
   * shrinks to its bare ↩ icon. Independent of `compact`. Optional/
   * defaults to false so direct renders (tests) don't need to pass it. */
  headerCompact?: boolean;
  /** The app-wide undo/redo history (see useUndoHistory), shared with the
   * main timer's title edits. Optional: without it, the Time Box keeps
   * its own. */
  history?: UndoHistory;
}

/** Whole-hour options for the Time Box settings popup's 시작/종료
 * dropdowns — "00:00".."23:00", matching the reference design's native
 * select/picker exactly (no half-hour granularity in this picker, unlike
 * the 30-min event grid itself). */
const HOUR_OPTIONS: string[] = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);

type DragState =
  | { kind: "create"; startIndex: number; currentIndex: number }
  | {
      kind: "move";
      id: string;
      grabOffset: number;
      duration: number;
      currentStart: number;
      /** Moving several selected events together: every one's slot range
       * at the start (the grabbed one included). */
      group?: { id: string; start: number; end: number }[];
      originalStart?: number;
    }
  | { kind: "resize-end"; id: string; originalStart: number; currentEnd: number }
  | { kind: "resize-start"; id: string; originalEnd: number; currentStart: number };

// Which handle resizes: "row" = a top/bottom edge strip; none = a corner
// handle. Both move the same way (one 30-min cell per row); the axis only
// names the handle.
type ResizeAxis = "row";

function makeId(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

const MIN_EVENT_MINUTES = 30;

// Events copied with ⌘C / Ctrl+C. Kept outside the component so they can
// be pasted into another day (⌘V / Ctrl+V) after switching dates.
let copiedEvents: EventItem[] = [];
// At most this many events can be marked BIG at once — matches the
// Memo panel's existing "BIG 3" concept (see deriveBig3/bigEventOrder in
// utils/events.ts), just now actually enforced where isBig gets turned
// on, rather than only ever being sliced down to 3 for display.
const MAX_BIG_EVENTS = 3;
const EVENT_BORDER = "1.5px solid var(--color-table-line)";

function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || el.isContentEditable;
}

export function Timetable({
  day,
  settings,
  visibleHours,
  onSettingsChange,
  onApplySettingsToAll,
  eventColorIntensity,
  showDialNumbers,
  onToggleDialNumbers,
  use24Hour,
  onToggle24Hour,
  elapsedBlur = true,
  onToggleElapsedBlur,
  showSeconds = false,
  onToggleShowSeconds,
  ringQuarters = false,
  onToggleRingQuarters,
  onDayChange,
  now,
  isToday,
  isPast,
  compact,
  headerCompact = false,
  history: historyProp,
}: Props) {
  const slots = useMemo(() => getSlots(settings), [settings]);
  const rows = useMemo(() => getRows(slots), [slots]);
  const totalSlots = slots.length;

  const [drag, setDrag] = useState<DragState | null>(null);
  const [editorTarget, setEditorTarget] = useState<EventItem | null>(null);
  const [editorAnchor, setEditorAnchor] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  // A right-click on one of several selected events: one tag for them all.
  const [tagPopup, setTagPopup] = useState<{ ids: string[]; x: number; y: number } | null>(null);
  // Whether this tag popup has already saved an undo step (typing a tag
  // letter by letter is one step).
  const tagUndoPushedRef = useRef(false);
  // Multiple events can be selected at once — a drag that sweeps over one
  // or more existing events selects all of them (see finishDrag's
  // "create" branch), same as a lasso-select; a plain click still selects
  // just the one event clicked.
  const [selectedEventIds, setSelectedEventIds] = useState<string[]>([]);
  // Undo/redo of day.events (see useUndoHistory): shared with the rest of
  // the app when `history` is given, otherwise this Time Box's own.
  const ownHistory = useUndoHistory(day, onDayChange);
  const history = historyProp ?? ownHistory;
  const pushUndoSnapshot = history.push;
  // The event whose title was last typed into — further title-only edits to
  // it join that same undo step (see commitEvent). Reset per editor opening.
  const typingIdRef = useRef<string | null>(null);
  useEffect(() => {
    typingIdRef.current = null;
  }, [editorTarget?.id]);
  const [selectedCellIndex, setSelectedCellIndex] = useState<number | null>(null);
  // Shift+click on another empty cell: the selection runs from
  // selectedCellIndex to here (only read while selectedCellIndex is set).
  const [selectedCellEnd, setSelectedCellEnd] = useState<number | null>(null);
  const selectedCellLo =
    selectedCellIndex === null ? null : Math.min(selectedCellIndex, selectedCellEnd ?? selectedCellIndex);
  const selectedCellHi =
    selectedCellIndex === null ? null : Math.max(selectedCellIndex, selectedCellEnd ?? selectedCellIndex);
  // Settings popup now applies every change immediately (no more
  // Cancel/Save) — see the 시작/종료 <select>s below — so there's no
  // draft state to hold here anymore, just whether it's open.
  const [settingsOpen, setSettingsOpen] = useState(false);
  // The settings popup's option buttons (숫자/24H...) stay folded
  // away until its ▼ toggle is clicked.
  const [settingsOptionsOpen, setSettingsOptionsOpen] = useState(false);
  // Compact/minimized Time Box only: a semi-transparent title preview
  // that follows the cursor while hovering an event's cells — the only
  // way to see an event's name there, since the grid itself hides titles
  // (and shows just the small BIG ring mark) once compact. Cleared
  // whenever compact turns off so a stale preview never lingers into the
  // normal layout.
  const [hoverPreview, setHoverPreview] = useState<{ id: string; title: string; x: number; y: number } | null>(
    null
  );
  // Normal layout: hovering an event shows its total length ("6시간") in a
  // tip centered just under its title (or the middle of its label box,
  // when untitled) — fixed-positioned off the label's own rect, so the
  // cells' overflow never clips it. Cleared when the pointer leaves.
  const [lengthTip, setLengthTip] = useState<{ text: string; x: number; y: number } | null>(null);
  const showLengthTip = (eventId: string, text: string) => {
    const box = gridRef.current?.querySelector<HTMLElement>(`[data-event-label="${CSS.escape(eventId)}"]`);
    if (!box) return;
    const title = box.querySelector<HTMLElement>(".timetable__event-label-title");
    const r = (title ?? box).getBoundingClientRect();
    setLengthTip({ text, x: r.left + r.width / 2, y: title ? r.bottom + 4 : r.top + r.height / 2 });
  };
  useEffect(() => {
    if (!compact) setHoverPreview(null);
  }, [compact]);
  const didDragMoveRef = useRef(false);
  const lastPointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  // The cell the pointer was last in during a drag (see the window
  // pointermove effect).
  const followSlotRef = useRef<number | null>(null);
  // The event a plain click last selected — shift+click selects every
  // event from here to the clicked one.
  const selectionAnchorIdRef = useRef<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const justClosedEditorRef = useRef(false);

  // Clicking anywhere outside the open Time Box settings popup — including
  // the gear button's own toggle click, excluded here so it doesn't
  // immediately reopen what it just closed — closes it. Same pattern as
  // the calendar popup's outside-click dismissal in App.tsx.
  useEffect(() => {
    if (!settingsOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (target?.closest(".timetable__settings-pop") || target?.closest(".timetable__gear")) {
        return;
      }
      setSettingsOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [settingsOpen]);

  // The gear button that opens/closes this popup is itself hidden once
  // the panel goes compact (see the header render below) — so if it was
  // already open when a resize crosses that threshold, close it rather
  // than leaving a popup on screen with no way to reopen/toggle it.
  useEffect(() => {
    if (compact) setSettingsOpen(false);
  }, [compact]);

  // A new date's data replaces any stale selection/editor state from before.
  useEffect(() => {
    setSelectedEventIds([]);
    setSelectedCellIndex(null);
    setEditorTarget(null);
  }, [day.date]);

  // Clicking outside the Time Box grid clears the current selection.
  useEffect(() => {
    const onDocPointerDown = (e: MouseEvent) => {
      if (gridRef.current && !gridRef.current.contains(e.target as Node)) {
        setSelectedEventIds([]);
        setSelectedCellIndex(null);
      }
    };
    document.addEventListener("mousedown", onDocPointerDown);
    return () => document.removeEventListener("mousedown", onDocPointerDown);
  }, []);

  // Clicking anywhere outside an open editor — the center timer panel,
  // the left panel, empty Time Box cells, anywhere — dismisses it. This
  // lives here (not inside EventEditor itself) specifically so it
  // survives the editor's own unmount: a real click is mousedown ->
  // mouseup -> click, and whatever's under the cursor (e.g. the main
  // timer, which toggles "모든 일정" on click) still receives that
  // trailing click right after we close — so a plain dismiss-click would
  // otherwise also silently trigger it. justClosedEditorRef is owned by
  // this always-mounted component, so it survives the editor's own
  // effect cleanup when it closes, letting the capture-phase click
  // listener still swallow that one trailing click before it reaches
  // whatever's underneath.
  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if ((editorTarget || tagPopup) && !(e.target as Element)?.closest?.(".event-editor")) {
        justClosedEditorRef.current = true;
        setEditorTarget(null);
        setTagPopup(null);
      }
    };
    const onClickCapture = (e: MouseEvent) => {
      if (justClosedEditorRef.current) {
        justClosedEditorRef.current = false;
        e.stopPropagation();
        e.preventDefault();
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("click", onClickCapture, true);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("click", onClickCapture, true);
    };
  }, [editorTarget, tagPopup]);

  // Backspace/Delete removes every selected event, OR the event whose
  // editor is currently open — but never while the user is typing in the
  // EventEditor's own inputs (or any other input/textarea/editable).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const editingExistingId =
        editorTarget && day.events.some((ev) => ev.id === editorTarget.id) ? editorTarget.id : null;
      const targetIds = selectedEventIds.length > 0 ? selectedEventIds : editingExistingId ? [editingExistingId] : [];
      if (targetIds.length === 0) return;
      if (e.key !== "Backspace" && e.key !== "Delete") return;
      if (isEditableTarget(e.target)) return;
      e.preventDefault();
      deleteEvents(targetIds);
      setSelectedEventIds([]);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedEventIds, editorTarget, day.events]);

  // ⌘C / Ctrl+C copies the selected events; ⌘V / Ctrl+V pastes them —
  // into this or any other day — at the selected empty cell: the first
  // one starts there (the rest keep their spacing). Never at their own
  // old times: with no empty cell selected, nothing is pasted. Nothing is
  // pasted either if any would overlap an event or fall outside the day. One undo step; the pasted events end up
  // selected.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      if (isEditableTarget(e.target)) return;
      const key = e.key.toLowerCase();
      if (key === "c") {
        const picked = day.events.filter((ev) => selectedEventIds.includes(ev.id));
        if (picked.length === 0) return;
        e.preventDefault();
        copiedEvents = picked.map((ev) => structuredClone(ev));
      } else if (key === "v") {
        if (copiedEvents.length === 0 || selectedCellLo === null) return;
        e.preventDefault();
        pasteEvents(copiedEvents);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const pasteEvents = (source: EventItem[]) => {
    const ext = toExtendedEvents(source, settings);
    const firstStart = Math.min(...ext.map((x) => x.extStart));
    if (selectedCellLo === null || !slots[selectedCellLo]) return;
    const shift = slots[selectedCellLo].start - firstStart;
    const rangeStart = slots[0]?.start ?? 0;
    const rangeEnd = slots[slots.length - 1]?.end ?? 0;
    const pasted: EventItem[] = [];
    for (let i = 0; i < source.length; i++) {
      const start = ext[i].extStart + shift;
      const end = ext[i].extEnd + shift;
      if (start < rangeStart || end > rangeEnd) return;
      if (hasOverlap(day.events, settings, start, end)) return;
      const all = [...day.events, ...pasted];
      const copy: EventItem = {
        ...structuredClone(source[i]),
        id: makeId(),
        start: formatHHmm(start),
        end: formatHHmm(end),
        evaluation: null,
      };
      // BIG stays only while the day's BIG cap allows it.
      if (copy.isBig && distinctBigCount(all, bigKey(copy)) >= MAX_BIG_EVENTS) copy.isBig = false;
      pasted.push(copy);
    }
    pushUndoSnapshot(day.events);
    onDayChange((prev) => ({ ...prev, events: [...prev.events, ...pasted] }));
    setSelectedCellIndex(null);
    setSelectedEventIds(pasted.map((p) => p.id));
  };

  const spans = useMemo(
    () => computeEventSlotSpans(day.events, slots, settings),
    [day.events, slots, settings]
  );

  const slotToEvent = useMemo(() => {
    const map = new Map<number, EventItem>();
    for (const span of spans) {
      for (const idx of span.slotIndices) map.set(idx, span.event);
    }
    return map;
  }, [spans]);

  // ↑ / ↓ move the selection — an empty cell or an event — to the cell
  // above / below it (an event there gets selected whole). Only the
  // selection moves; no event changes.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || editorTarget || isEditableTarget(e.target)) return;
      let lo: number;
      let hi: number;
      if (selectedEventIds.length > 0) {
        const id = selectedEventIds.includes(selectionAnchorIdRef.current ?? "")
          ? selectionAnchorIdRef.current
          : selectedEventIds[selectedEventIds.length - 1];
        const span = spans.find((sp) => sp.event.id === id);
        if (!span) return;
        lo = Math.min(...span.slotIndices);
        hi = Math.max(...span.slotIndices);
      } else if (selectedCellIndex !== null) {
        lo = Math.min(selectedCellIndex, selectedCellEnd ?? selectedCellIndex);
        hi = Math.max(selectedCellIndex, selectedCellEnd ?? selectedCellIndex);
      } else return;
      e.preventDefault();
      const to = e.key === "ArrowUp" ? lo - 1 : hi + 1;
      if (to < 0 || to >= slots.length) return;
      const event = slotToEvent.get(to);
      if (event) {
        selectionAnchorIdRef.current = event.id;
        setSelectedEventIds([event.id]);
        setSelectedCellIndex(null);
      } else {
        setSelectedCellIndex(to);
        setSelectedCellEnd(null);
        setSelectedEventIds([]);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  // The Time Box cell background shows the event's own color once one is
  // picked (undefined/"" = the white default). On top of that, a gray
  // border traces the outline of each event's cells — one 30-min cell per
  // row, top to bottom. The line between two cells is drawn only by the
  // UPPER cell's bottom border, so it never doubles up; the very last
  // cell's bottom and the first row's top are the table's own border.
  const eventCellBorders = (slot: Slot): React.CSSProperties => {
    const idx = slot.index;
    const own = slotToEvent.get(idx);
    const style: React.CSSProperties = {};

    const isLastRow = idx + 1 >= totalSlots;
    const downEvent = isLastRow ? undefined : slotToEvent.get(idx + 1);
    if (!isLastRow && own?.id !== downEvent?.id && (own || downEvent)) {
      style.borderBottom = EVENT_BORDER;
    }

    if (own) {
      style.borderLeft = EVENT_BORDER;
      style.borderRight = EVENT_BORDER;
    }
    // Pull the cell over the hour-label column's 1px divider on the left
    // and the table's own outer border on the right, so the event's 1.5px
    // sides cover them instead of sitting beside them as a doubled line.
    if (own || style.borderBottom) {
      style.marginLeft = "-1px";
      style.marginRight = "-1.5px";
    }

    return style;
  };

  const totalRows = rows.length;

  // One label box per event: its cells from first to last (all full width).
  const eventLabelBoxes = useMemo(
    () =>
      spans
        .filter((span) => span.slotIndices.length > 0)
        .map((span) => ({
          key: span.event.id,
          span,
          first: Math.min(...span.slotIndices),
          last: Math.max(...span.slotIndices),
        })),
    [spans]
  );

  // Tagged events: an outline around each, one around a run of
  // back-to-back events with the same tag (its tag shown once, on top).
  const tagGroups = useMemo(() => {
    const groups: { tag: string; first: number; last: number; ids: string[] }[] = [];
    for (const box of [...eventLabelBoxes].sort((a, b) => a.first - b.first)) {
      const tag = box.span.event.tag;
      if (!tag) continue;
      const prev = groups[groups.length - 1];
      if (prev && prev.tag === tag && prev.last + 1 === box.first) {
        prev.last = box.last;
        prev.ids.push(box.span.event.id);
      } else groups.push({ tag, first: box.first, last: box.last, ids: [box.span.event.id] });
    }
    return groups;
  }, [eventLabelBoxes]);

  // Every tag outline blinks in step: each one's blink is pinned to the
  // page's own clock, not to when that outline first appeared.
  useLayoutEffect(() => {
    for (const el of document.querySelectorAll<HTMLElement>(".timetable__tag-group")) {
      for (const a of el.getAnimations?.() ?? []) a.startTime = 0;
    }
  });

  const nowExt = nowExtendedMinutes(slots[0]?.start ?? 0, now);

  // Continuous (not slot-snapped) vertical position for the current-time
  // line, as a percentage of the whole .timetable__rows box — same
  // percentage-against-the-whole-area technique as the label layer above,
  // just driven by nowExt instead of a row index. nowExtendedMinutes is
  // already cross-midnight-aware (relative to slots[0].start), so a range
  // like 07:00→02:00 "just works" without special-casing here: a wall
  // time of 01:30 naturally resolves to something like 25.5h, which lands
  // inside [rangeStart, rangeEnd] exactly like any other in-range instant.
  const rangeStart = slots[0]?.start ?? 0;
  const rangeEnd = slots[slots.length - 1]?.end ?? 0;
  const showNowLine = isToday && nowExt >= rangeStart && nowExt <= rangeEnd && rangeEnd > rangeStart;
  const nowLineTopPercent = showNowLine ? ((nowExt - rangeStart) / (rangeEnd - rangeStart)) * 100 : 0;

  // visibleHours: the rows box is rows/visibleHours times the window's
  // height and scrolls inside it; it starts with the hour now in the
  // middle (5 before, 5 after for 11), and comes back there each hour.
  const windowRows = visibleHours && rows.length > visibleHours ? visibleHours : null;
  const rowsStyle: React.CSSProperties | undefined = windowRows
    ? { flex: "none", height: `${(rows.length / windowRows) * 100}%` }
    : undefined;
  const centerRow = showNowLine ? Math.min(rows.length - 1, Math.floor((nowExt - rangeStart) / 60)) : 0;
  const rowsWindowRef = useRef<HTMLDivElement>(null);
  // Hours out of view above / below: shown as a ▲ / ▼ at that edge.
  const [moreHours, setMoreHours] = useState({ above: false, below: false });
  const updateMoreHours = useCallback(() => {
    const el = rowsWindowRef.current;
    if (!el) return;
    const above = el.scrollTop > 1;
    const below = el.scrollTop + el.clientHeight < el.scrollHeight - 1;
    setMoreHours((prev) => (prev.above === above && prev.below === below ? prev : { above, below }));
  }, []);
  useLayoutEffect(() => {
    const el = rowsWindowRef.current;
    if (!el || !windowRows) return;
    el.scrollTop = (centerRow - Math.floor(windowRows / 2)) * (el.scrollHeight / rows.length);
    updateMoreHours();
  }, [windowRows, centerRow, rows.length, day.date, updateMoreHours]);

  // While the editor is open for a brand-new (not-yet-saved) event, show its
  // slot range as a preview so the "temporary event" reads as one thing.
  const isEditingNewDraft = editorTarget !== null && !day.events.some((e) => e.id === editorTarget.id);
  const draftSlotIndices = useMemo(() => {
    if (!editorTarget || !isEditingNewDraft) return new Set<number>();
    const draftSpans = computeEventSlotSpans([editorTarget], slots, settings);
    return new Set(draftSpans[0]?.slotIndices ?? []);
  }, [editorTarget, isEditingNewDraft, slots, settings]);

  const commitEvent = (candidate: EventItem): boolean => {
    const extS = toExtendedEvents([candidate], settings)[0];
    const duration = extS.extEnd - extS.extStart;
    if (duration < MIN_EVENT_MINUTES) return false;
    const rangeStart = slots[0]?.start ?? 0;
    const rangeEnd = slots[slots.length - 1]?.end ?? 0;
    if (extS.extStart < rangeStart || extS.extEnd > rangeEnd) return false;
    if (hasOverlap(day.events, settings, extS.extStart, extS.extEnd, candidate.id)) {
      return false;
    }
    // Turning BIG on past the cap is rejected the same silent way an
    // overlap or too-short duration is — the editor's toggle just has no
    // visible effect (see EventEditor's own Props doc comment).
    // Same-titled events count as one BIG item (see bigKey), so the cap is
    // on distinct titles.
    if (candidate.isBig && distinctBigCount(day.events, bigKey(candidate)) >= MAX_BIG_EVENTS) {
      return false;
    }
    // Every saved change is one undo step (되돌리기) — except that typing a
    // title keystroke by keystroke makes one step for the whole word.
    const existing = day.events.find((e) => e.id === candidate.id);
    const changed = existing
      ? Object.keys({ ...existing, ...candidate }).filter(
          (k) =>
            JSON.stringify((existing as unknown as Record<string, unknown>)[k]) !==
            JSON.stringify((candidate as unknown as Record<string, unknown>)[k])
        )
      : ["new"];
    if (changed.length === 0) return true;
    const titleOnly = changed.length === 1 && changed[0] === "title";
    if (!(titleOnly && typingIdRef.current === candidate.id)) pushUndoSnapshot(day.events);
    typingIdRef.current = titleOnly ? candidate.id : null;
    onDayChange((prev) => ({
      ...prev,
      events: saveWithBigGroup(prev.events, candidate, prev.events.find((e) => e.id === candidate.id)),
    }));
    return true;
  };

  // Extending an event's END so it would run into the next event(s) used
  // to be a silent no-op (commitEvent's own overlap check rejected it).
  // Growing forward instead pushes the events it runs into: each one that
  // would now overlap is moved back just enough to start where the one
  // before it ends, and a free gap along the way absorbs the push (events
  // past it stay put). If the pushed chain reaches the day's end time,
  // its last event is shortened (never shifted past the day's own
  // boundary). Returns false (no-op, nothing committed) only when there
  // truly isn't enough room left to absorb the extension at all.
  const resizeEndWithCascade = (id: string, newExtEnd: number): boolean => {
    const range = getExtendedRange(settings);
    const extended = toExtendedEvents(day.events, settings);
    const target = extended.find((e) => e.id === id);
    if (!target) return false;
    const delta = newExtEnd - target.extEnd;
    if (delta <= 0) return false;

    const later = extended
      .filter((e) => e.id !== id && e.extStart >= target.extEnd)
      .sort((a, b) => a.extStart - b.extStart);

    if (later.length === 0) {
      // Nothing after it — a plain extension, capped at the day's end.
      if (newExtEnd > range.end) return false;
      pushUndoSnapshot(day.events);
      onDayChange((prev) => ({
        ...prev,
        events: prev.events.map((e) => (e.id === id ? { ...e, end: formatHHmm(newExtEnd) } : e)),
      }));
      return true;
    }

    const shifted: typeof later = [];
    let cursor = newExtEnd;
    for (const e of later) {
      if (e.extStart >= cursor) break; // a gap absorbs the rest of the push
      const push = cursor - e.extStart;
      shifted.push({ ...e, extStart: e.extStart + push, extEnd: e.extEnd + push });
      cursor = e.extEnd + push;
    }
    const last = shifted[shifted.length - 1];
    const overflow = Math.max(0, last.extEnd - range.end);
    if (overflow > 0) last.extEnd -= overflow;

    // No room left at all — reject the whole resize rather than leaving
    // the last event with a zero/negative duration.
    if (last.extEnd - last.extStart < MIN_EVENT_MINUTES) return false;

    // This resize cascaded into later events — captured as one undo step
    // (see pushUndoSnapshot / undo below) before applying it, same as a
    // delete, so 되돌리기 unwinds it in one click.
    pushUndoSnapshot(day.events);
    const shiftedById = new Map(shifted.map((e) => [e.id, e]));
    onDayChange((prev) => ({
      ...prev,
      events: prev.events.map((e) => {
        if (e.id === id) return { ...e, end: formatHHmm(newExtEnd) };
        const s = shiftedById.get(e.id);
        return s ? { ...e, start: formatHHmm(s.extStart), end: formatHHmm(s.extEnd) } : e;
      }),
    }));
    return true;
  };

  // Deleting is captured as an undo snapshot (see pushUndoSnapshot / undo
  // below) so it can be brought back with one click via the 되돌리기
  // button — a batch delete (multi-select Backspace) captures the whole
  // batch as one undo step, not one step per event.
  const deleteEvents = (ids: string[]) => {
    const removed = day.events.filter((e) => ids.includes(e.id));
    if (removed.length === 0) return;
    pushUndoSnapshot(day.events);
    onDayChange((prev) => ({ ...prev, events: prev.events.filter((e) => !ids.includes(e.id)) }));
    setEditorTarget((prev) => (prev && ids.includes(prev.id) ? null : prev));
    setSelectedEventIds((prev) => prev.filter((sid) => !ids.includes(sid)));
  };

  // ---- Slot-cell pointer interaction (30-minute unit; drag-only — a plain
  // click/double-click is handled separately below via onClick/onDoubleClick) ----
  // Dragging an existing event's body always MOVES it (never resizes) —
  // resizing only happens via the dedicated (invisible) hit zones at the
  // event's first cell (start) and last cell (end) — see beginResizeStart
  // / beginResizeEnd.
  const beginDrag = (slotIndex: number) => {
    didDragMoveRef.current = false;
    const event = slotToEvent.get(slotIndex);
    if (!event) {
      setDrag({ kind: "create", startIndex: slotIndex, currentIndex: slotIndex });
      return;
    }
    const span = spans.find((s) => s.event.id === event.id)!;
    const eventStart = Math.min(...span.slotIndices);
    const eventEnd = Math.max(...span.slotIndices);
    // Grabbing one of several selected events moves them all together.
    const group =
      selectedEventIds.length > 1 && selectedEventIds.includes(event.id)
        ? spans
            .filter((sp) => selectedEventIds.includes(sp.event.id))
            .map((sp) => ({ id: sp.event.id, start: Math.min(...sp.slotIndices), end: Math.max(...sp.slotIndices) }))
        : undefined;
    setDrag({
      kind: "move",
      id: event.id,
      grabOffset: slotIndex - eventStart,
      duration: eventEnd - eventStart,
      currentStart: eventStart,
      group,
      originalStart: eventStart,
    });
  };

  const beginResizeEnd = (eventId: string) => {
    didDragMoveRef.current = false;
    const span = spans.find((s) => s.event.id === eventId);
    const eventStart = span ? Math.min(...span.slotIndices) : 0;
    const eventEnd = span ? Math.max(...span.slotIndices) : 0;
    setDrag({ kind: "resize-end", id: eventId, originalStart: eventStart, currentEnd: eventEnd });
  };

  const beginResizeStart = (eventId: string) => {
    didDragMoveRef.current = false;
    const span = spans.find((s) => s.event.id === eventId);
    const eventStart = span ? Math.min(...span.slotIndices) : 0;
    const eventEnd = span ? Math.max(...span.slotIndices) : 0;
    setDrag({ kind: "resize-start", id: eventId, originalEnd: eventEnd, currentStart: eventStart });
  };

  // The resize handles are tiny (14px) hit zones, so relying on the pointer
  // visually hovering each cell in turn (native pointerenter) can skip a
  // cell — or several — on a real trackpad/mouse, making the resize jump
  // by more than one 30-min slot per movement. Capturing the pointer on
  // the handle and, on every move, asking the browser which cell is
  // actually under the cursor right now (regardless of hover transitions)
  // gives a reliable, exact one-slot-at-a-time result and — since it
  // drives the same `dragOverSlot` state update on every move — a live
  // preview instead of only updating once the drag ends.
  const onResizeHandlePointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };

  // Dragging only goes up and down: the cell is looked up at the
  // pointer's height in the cells' own column, wherever the pointer is
  // sideways (even off the table).
  const slotAtY = (clientY: number): number | null => {
    const col = gridRef.current?.querySelector("[data-slot-index]")?.getBoundingClientRect();
    if (!col || !document.elementFromPoint) return null;
    const target = document.elementFromPoint(col.left + col.width / 2, clientY);
    const cellEl = target?.closest("[data-slot-index]") as HTMLElement | null;
    if (!cellEl) return null;
    const idx = Number(cellEl.dataset.slotIndex);
    return Number.isNaN(idx) ? null : idx;
  };

  const onResizeHandlePointerMove = (e: React.PointerEvent) => {
    const idx = slotAtY(e.clientY);
    if (idx !== null) dragOverSlot(idx);
  };

  const dragOverSlot = (slotIndex: number) => {
    if (!drag) return;
    didDragMoveRef.current = true;
    if (drag.kind === "create") {
      setDrag({ ...drag, currentIndex: slotIndex });
    } else if (drag.kind === "move") {
      if (drag.group && drag.originalStart !== undefined) {
        // Same shift for the whole group, kept inside the day.
        const lo = Math.min(...drag.group.map((g) => g.start));
        const hi = Math.max(...drag.group.map((g) => g.end));
        const shift = Math.min(
          Math.max(slotIndex - drag.grabOffset - drag.originalStart, -lo),
          totalSlots - 1 - hi
        );
        setDrag({ ...drag, currentStart: drag.originalStart + shift });
        return;
      }
      const newStart = Math.min(
        Math.max(slotIndex - drag.grabOffset, 0),
        totalSlots - 1 - drag.duration
      );
      setDrag({ ...drag, currentStart: newStart });
    } else if (drag.kind === "resize-end") {
      const newEnd = Math.max(Math.min(slotIndex, totalSlots - 1), drag.originalStart);
      setDrag({ ...drag, currentEnd: newEnd });
    } else if (drag.kind === "resize-start") {
      const newStart = Math.min(Math.max(slotIndex, 0), drag.originalEnd);
      setDrag({ ...drag, currentStart: newStart });
    }
  };

  const finishDrag = () => {
    if (!drag) return;
    // A "create" drag with no actual movement is just a click on an empty
    // cell — that's handled by onClick (select-only), not here.
    if (drag.kind === "create") {
      if (didDragMoveRef.current) {
        const lo = Math.min(drag.startIndex, drag.currentIndex);
        const hi = Math.max(drag.startIndex, drag.currentIndex);
        // If the dragged range swept over one or more existing events
        // (a lasso/rubber-band selection over empty space that happens to
        // contain events), select all of them — same end state as
        // clicking each one — instead of trying to create a new event
        // there. Backspace/Delete afterward removes every selected event.
        const touchedIds = new Set<string>();
        for (let i = lo; i <= hi; i++) {
          const ev = slotToEvent.get(i);
          if (ev) touchedIds.add(ev.id);
        }
        if (touchedIds.size > 0) {
          setSelectedEventIds([...touchedIds]);
          setSelectedCellIndex(null);
        } else {
          const extStart = slots[lo].start;
          const extEnd = slots[hi].end;
          if (hasOverlap(day.events, settings, extStart, extEnd)) {
            // Overlap — silently rejected, no error message shown.
          } else {
            const draft: EventItem = {
              id: makeId(),
              title: "",
              start: formatHHmm(extStart),
              end: formatHHmm(extEnd),
              color: "",
              evaluation: null,
              restMinutes: 0,
            };
            setEditorTarget(draft);
            setEditorAnchor(lastPointerRef.current);
          }
        }
      }
    } else if (drag.kind === "move" && drag.group && drag.originalStart !== undefined) {
      // Several selected events moved together: each keeps its own length
      // and shifts by the same time. Rejected as a whole if any would
      // overlap an event outside the group or leave the day.
      const shiftMin = (drag.currentStart - drag.originalStart) * 30;
      if (didDragMoveRef.current && shiftMin !== 0) {
        const ids = new Set(drag.group.map((g) => g.id));
        const others = day.events.filter((e) => !ids.has(e.id));
        const rangeStart = slots[0]?.start ?? 0;
        const rangeEnd = slots[slots.length - 1]?.end ?? 0;
        const moved = toExtendedEvents(
          day.events.filter((e) => ids.has(e.id)),
          settings
        ).map((e) => ({ ...e, extStart: e.extStart + shiftMin, extEnd: e.extEnd + shiftMin }));
        const ok = moved.every(
          (e) =>
            e.extStart >= rangeStart && e.extEnd <= rangeEnd && !hasOverlap(others, settings, e.extStart, e.extEnd)
        );
        if (ok) {
          pushUndoSnapshot(day.events);
          const byId = new Map(moved.map((e) => [e.id, e]));
          onDayChange((prev) => ({
            ...prev,
            events: prev.events.map((e) => {
              const m = byId.get(e.id);
              return m ? { ...e, start: formatHHmm(m.extStart), end: formatHHmm(m.extEnd) } : e;
            }),
          }));
        }
      }
    } else if (drag.kind === "move") {
      if (didDragMoveRef.current) {
        const original = day.events.find((e) => e.id === drag.id);
        if (original) {
          const extStart = slots[drag.currentStart].start;
          const extEnd = slots[drag.currentStart + drag.duration].end;
          const moved = formatHHmm(extStart) !== original.start;
          if (hasOverlap(day.events, settings, extStart, extEnd, drag.id)) {
            // Overlap — silently rejected, no error message shown.
          } else if (moved) {
            // Undoable via commitEvent's own snapshot.
            commitEvent({ ...original, start: formatHHmm(extStart), end: formatHHmm(extEnd) });
          }
        }
      }
    } else if (drag.kind === "resize-end") {
      if (didDragMoveRef.current) {
        const original = day.events.find((e) => e.id === drag.id);
        if (original) {
          const extStart = slots[drag.originalStart].start;
          const extEnd = slots[drag.currentEnd].end;
          if (!hasOverlap(day.events, settings, extStart, extEnd, drag.id)) {
            commitEvent({ ...original, end: formatHHmm(extEnd) });
          } else {
            // Growing into the next event(s) — push them forward instead
            // of silently rejecting (see resizeEndWithCascade above).
            resizeEndWithCascade(drag.id, extEnd);
          }
        }
      }
    } else if (drag.kind === "resize-start") {
      if (didDragMoveRef.current) {
        const original = day.events.find((e) => e.id === drag.id);
        if (original) {
          const extStart = slots[drag.currentStart].start;
          const extEnd = slots[drag.originalEnd].end;
          if (hasOverlap(day.events, settings, extStart, extEnd, drag.id)) {
            // Overlap — silently rejected, no error message shown.
          } else {
            commitEvent({ ...original, start: formatHHmm(extStart) });
          }
        }
      }
    }
    setDrag(null);
  };

  // Commit on pointerup anywhere (not just over the grid), since a drag can
  // end after the pointer leaves the original cell.
  //
  // This subscribes exactly ONCE (not on every `drag` change) and always
  // calls the latest `finishDrag` via a ref that's kept in sync on every
  // render. The previous version re-subscribed the listener on every
  // `dragOverSlot` update (since `drag` gets a new object identity on each
  // pointermove/pointerenter) — dozens of times over the course of a single
  // drag. That created a real race: if a native "pointerup" fired in the
  // brief window between the last pointermove's state update and React
  // actually re-running this effect to attach the listener closing over
  // that newest state, `finishDrag` would run with a ONE-STEP-STALE `drag`
  // (e.g. `currentEnd` one slot short of where the pointer actually was) —
  // intermittently landing exactly on the boundary between "grows into
  // empty space" (committed as a plain resize) and "grows into the next
  // event" (meant to cascade), which is why the cascade-push-forward
  // behavior worked sometimes and silently didn't others. Reading through
  // a ref removes the resubscription entirely, so there's no window left
  // for that race.
  const finishDragRef = useRef(finishDrag);
  finishDragRef.current = finishDrag;
  //
  // Some releases never arrive as a pointerup — the browser's context menu
  // swallows it, or the button is let go outside the window — which used
  // to leave the drag running, so merely hovering cells kept extending it
  // and the next click committed it. Such a drag is dropped (not
  // committed) on pointercancel or on the first move with no button held.
  useEffect(() => {
    const handleUp = () => finishDragRef.current();
    const cancel = () => {
      didDragMoveRef.current = false;
      setDrag(null);
    };
    const handleMove = (e: PointerEvent) => {
      if (e.buttons === 0) cancel();
    };
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("pointermove", handleMove);
    return () => {
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("pointermove", handleMove);
    };
  }, []);

  // While dragging, moving the pointer sideways (even off the table)
  // still follows its height.
  useEffect(() => {
    if (!drag) {
      followSlotRef.current = null;
      return;
    }
    // Only reaching another cell counts — a jiggle inside the pressed one
    // would otherwise make a click (or shift+click) a 1-cell drag.
    if (followSlotRef.current === null) followSlotRef.current = slotAtY(lastPointerRef.current.y);
    const follow = (e: PointerEvent) => {
      if (e.buttons === 0) return;
      const idx = slotAtY(e.clientY);
      if (idx === null || idx === followSlotRef.current) return;
      followSlotRef.current = idx;
      dragOverSlot(idx);
    };
    window.addEventListener("pointermove", follow);
    return () => window.removeEventListener("pointermove", follow);
  });

  // Only a plain primary-button press starts a drag — a right-click (or
  // macOS ctrl+click) opens a context menu that eats its release.
  const isDragButton = (e: React.PointerEvent) => e.button === 0 && !e.ctrlKey;

  // ---- Plain click = select. Double click = edit. ----
  const handleCellClick = (slotIndex: number, event: EventItem | undefined, e: React.MouseEvent) => {
    if (didDragMoveRef.current) {
      // A real drag (create/move/resize) just finished — the trailing click
      // that browsers fire afterwards should not also trigger a selection.
      didDragMoveRef.current = false;
      return;
    }
    lastPointerRef.current = { x: e.clientX, y: e.clientY };
    const anchorSpan = spans.find((sp) => sp.event.id === selectionAnchorIdRef.current);
    const targetSpan = event ? spans.find((sp) => sp.event.id === event.id) : undefined;
    if (e.metaKey && event) {
      // ⌘+click adds the event to the selection, or takes it back out.
      selectionAnchorIdRef.current = event.id;
      setSelectedEventIds((prev) =>
        prev.includes(event.id) ? prev.filter((id) => id !== event.id) : [...prev, event.id]
      );
      setSelectedCellIndex(null);
    } else if (e.shiftKey && anchorSpan && targetSpan) {
      // Shift+click selects the anchor, the clicked event, and every
      // event between them (by start slot).
      const a = Math.min(...anchorSpan.slotIndices);
      const b = Math.min(...targetSpan.slotIndices);
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      setSelectedEventIds(
        spans
          .filter((sp) => {
            const start = Math.min(...sp.slotIndices);
            return start >= lo && start <= hi;
          })
          .map((sp) => sp.event.id)
      );
      setSelectedCellIndex(null);
    } else if (event) {
      selectionAnchorIdRef.current = event.id;
      setSelectedEventIds([event.id]);
      setSelectedCellIndex(null);
    } else if (e.shiftKey && selectedCellIndex !== null) {
      setSelectedCellEnd(slotIndex);
      // An all-empty range opens a new event over it, as dragging it out
      // would.
      const lo = Math.min(selectedCellIndex, slotIndex);
      const hi = Math.max(selectedCellIndex, slotIndex);
      let empty = true;
      for (let i = lo; i <= hi; i++) if (slotToEvent.has(i)) empty = false;
      if (empty && slots[lo] && slots[hi] && !hasOverlap(day.events, settings, slots[lo].start, slots[hi].end)) {
        setEditorTarget({
          id: makeId(),
          title: "",
          start: formatHHmm(slots[lo].start),
          end: formatHHmm(slots[hi].end),
          color: "",
          evaluation: null,
          restMinutes: 0,
        });
        setEditorAnchor({ x: e.clientX, y: e.clientY });
      }
    } else {
      setSelectedCellIndex(slotIndex);
      setSelectedCellEnd(null);
      setSelectedEventIds([]);
    }
  };

  const handleCellDoubleClick = (slot: Slot, event: EventItem | undefined, e: React.MouseEvent) => {
    e.stopPropagation();
    lastPointerRef.current = { x: e.clientX, y: e.clientY };
    setSelectedEventIds([]);
    setSelectedCellIndex(null);
    if (event) {
      setEditorTarget(event);
    } else {
      const draft: EventItem = {
        id: makeId(),
        title: "",
        start: formatHHmm(slot.start),
        end: formatHHmm(slot.end),
        color: "",
        evaluation: null,
        restMinutes: 0,
      };
      setEditorTarget(draft);
    }
    setEditorAnchor({ x: e.clientX, y: e.clientY });
  };

  // A right-click on an existing event opens its editor, same as a
  // double-click — but does nothing on an empty cell (no browser context
  // menu suppressed there, and no new draft created).
  const handleCellContextMenu = (event: EventItem | undefined, e: React.MouseEvent) => {
    if (!event) return;
    e.preventDefault();
    e.stopPropagation();
    // On one of several selected events: a tag popup for all of them.
    if (selectedEventIds.length > 1 && selectedEventIds.includes(event.id)) {
      tagUndoPushedRef.current = false;
      setEditorTarget(null);
      setTagPopup({ ids: selectedEventIds, x: e.clientX, y: e.clientY });
      return;
    }
    setSelectedEventIds([]);
    setSelectedCellIndex(null);
    setEditorTarget(event);
    setEditorAnchor({ x: e.clientX, y: e.clientY });
  };

  const previewIndices: Set<number> = (() => {
    if (!drag) return new Set();
    if (drag.kind === "create") {
      const lo = Math.min(drag.startIndex, drag.currentIndex);
      const hi = Math.max(drag.startIndex, drag.currentIndex);
      const out = new Set<number>();
      for (let i = lo; i <= hi; i++) out.add(i);
      return out;
    }
    if (drag.kind === "move") {
      const out = new Set<number>();
      if (drag.group && drag.originalStart !== undefined) {
        const shift = drag.currentStart - drag.originalStart;
        for (const g of drag.group) for (let i = g.start + shift; i <= g.end + shift; i++) out.add(i);
        return out;
      }
      for (let i = drag.currentStart; i <= drag.currentStart + drag.duration; i++) out.add(i);
      return out;
    }
    if (drag.kind === "resize-end") {
      const out = new Set<number>();
      for (let i = drag.originalStart; i <= drag.currentEnd; i++) out.add(i);
      return out;
    }
    if (drag.kind === "resize-start") {
      const out = new Set<number>();
      for (let i = drag.currentStart; i <= drag.originalEnd; i++) out.add(i);
      return out;
    }
    return new Set();
  })();

  const draggedEventId = drag && "id" in drag ? drag.id : null;
  // Every event being dragged (a moved group's members, or just the one).
  const draggedIds = new Set(
    drag?.kind === "move" && drag.group ? drag.group.map((g) => g.id) : draggedEventId ? [draggedEventId] : []
  );

  const renderResizeHandle = (
    eventId: string,
    which: "start" | "end",
    axis: ResizeAxis | undefined,
    cls: string
  ) => (
    <div
      key={which + (axis ?? "corner") + cls}
      className={"timetable__resize-handle" + (cls ? " " + cls : "")}
      // The corner handles keep their original test ids.
      data-testid={axis ? `resize-handle-${which}-${axis}-${eventId}` : which === "start" ? `resize-handle-start-${eventId}` : `resize-handle-${eventId}`}
      onPointerDown={(e) => {
        e.stopPropagation();
        if (!isDragButton(e)) return;
        lastPointerRef.current = { x: e.clientX, y: e.clientY };
        if (which === "start") beginResizeStart(eventId);
        else beginResizeEnd(eventId);
        onResizeHandlePointerDown(e);
      }}
      onPointerMove={onResizeHandlePointerMove}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    />
  );

  const renderCell = (slot: Slot) => {
    const event = slotToEvent.get(slot.index);
    const isDraggingThisEvent = !!event && draggedIds.has(event.id);
    // The live prospective range (previewIndices) always reflects the
    // CURRENT in-progress drag/resize target, updated on every pointer
    // move — showing it directly (for every drag kind, not just create)
    // is what makes the selection preview update in real time instead of
    // only appearing once the drag finishes.
    const inPreview = (i: number) => previewIndices.has(i) || draftSlotIndices.has(i);
    const showPreview = inPreview(slot.index);
    // The preview's dashed lines mark every cell (so the span's cell count
    // shows), but each line between two cells is drawn only once — a cell
    // always draws its top, and its bottom only at the region's end.
    const previewEdges = showPreview
      ? " is-preview-top is-preview-left is-preview-right" + (!inPreview(slot.index + 1) ? " is-preview-bottom" : "")
      : "";
    // The cell shows the event's own chosen color (or the white default
    // when none has been picked yet) behind a black outline of the
    // region (see eventCellBorders). A subtle neutral tint is layered on
    // top while dragging/creating/editing so the in-progress selection
    // remains visible regardless of the underlying color.
    // An excluded event always renders as the shared gray (same shade as
    // REST/the panel background), overriding whatever color it was
    // otherwise assigned — matches the "제외" toggle in EventEditor.
    const background = event
      ? event.excluded
        ? "var(--color-gray-event)"
        : event.color
          ? displayColor(event.color, eventColorIntensity)
          : undefined
      : undefined;
    const previewBackground = showPreview ? "rgba(0,0,0,0.14)" : undefined;

    const span = event ? spans.find((s) => s.event.id === event.id) : undefined;
    const restGrayStart =
      event && span ? internalRestGrayStart(slot, span.extStart, span.extEnd, getRestMinutes(event)) : 1;

    const isSelectedEvent = !!event && selectedEventIds.includes(event.id) && !isDraggingThisEvent;
    const isSelectedCell =
      !event && selectedCellLo !== null && slot.index >= selectedCellLo && slot.index <= selectedCellHi!;
    const isLastCellOfEvent = !!(event && span && slot.index === Math.max(...span.slotIndices));
    const isFirstCellOfEvent = !!(event && span && slot.index === Math.min(...span.slotIndices));
    // A different event directly above this cell (sharing its top line).
    const upAbove = slotToEvent.get(slot.index - 1);
    const upEvent = upAbove && upAbove.id !== event?.id ? upAbove : undefined;
    // A different event directly below (sharing its bottom line).
    const downBelow = slotToEvent.get(slot.index + 1);
    const downEvent = downBelow && downBelow.id !== event?.id ? downBelow : undefined;
    // On a line between two events, a selected event's own edge wins over
    // its unselected neighbor's.
    const isSel = (e: EventItem | undefined) => !!e && selectedEventIds.includes(e.id);
    const topLineMovesUp = !!upEvent && !(isSel(event) && !isSel(upEvent));
    const bottomLineMovesDown = !!downEvent && isSel(downEvent) && !isSel(event);

    return (
      <div
        key={slot.index}
        className={
          "timetable__cell" +
          (event ? " has-event" : "") +
          (showPreview ? " is-preview" + previewEdges : "") +
          (isSelectedEvent ? " is-selected" : "") +
          (isSelectedCell
            ? " is-cell-selected" +
              // One outline around a selected run of empty cells.
              (slot.index === selectedCellLo || slotToEvent.has(slot.index - 1) ? " is-cell-selected-top" : "") +
              (slot.index === selectedCellHi || slotToEvent.has(slot.index + 1) ? " is-cell-selected-bottom" : "")
            : "")
        }
        data-slot-index={slot.index}
        style={{
          backgroundColor: previewBackground ?? background,
          // An event cell drops the faint grid lines (.timetable__cell's
          // background-image) so none cross the event or its title.
          ...(event ? { backgroundImage: "none" } : null),
          ...eventCellBorders(slot),
        }}
        onPointerDown={(e) => {
          if (!isDragButton(e)) return;
          lastPointerRef.current = { x: e.clientX, y: e.clientY };
          // On an event's bottom line itself (the cell's border, below the
          // bottom-edge handle): resize the event's end, like the handle.
          if (
            event &&
            span &&
            !span.slotIndices.includes(slot.index + 1) &&
            e.currentTarget.clientHeight > 0 &&
            e.nativeEvent.offsetY >= e.currentTarget.clientHeight
          ) {
            e.stopPropagation();
            if (bottomLineMovesDown && downEvent) beginResizeStart(downEvent.id);
            else beginResizeEnd(event.id);
            onResizeHandlePointerDown(e);
            return;
          }
          beginDrag(slot.index);
        }}
        onPointerMove={drag?.kind === "resize-end" ? onResizeHandlePointerMove : undefined}
        onPointerEnter={() => dragOverSlot(slot.index)}
        onClick={(e) => handleCellClick(slot.index, event, e)}
        onDoubleClick={(e) => handleCellDoubleClick(slot, event, e)}
        onContextMenu={(e) => handleCellContextMenu(event, e)}
        onMouseEnter={(e) => {
          if (compact && event) {
            setHoverPreview({ id: event.id, title: event.title || "(제목 없음)", x: e.clientX, y: e.clientY });
          }
          // Hovering an event shows its total length, e.g. "6시간".
          if (!compact && event && span) showLengthTip(event.id, formatMinutesDuration(span.extEnd - span.extStart));
        }}
        onMouseMove={(e) => {
          if (compact && event) {
            setHoverPreview((prev) =>
              prev && prev.id === event.id ? { ...prev, x: e.clientX, y: e.clientY } : prev
            );
          }
        }}
        onMouseLeave={() => {
          if (compact) setHoverPreview(null);
          setLengthTip(null);
        }}
      >
        {event && restGrayStart < 1 && (
          <div className="timetable__cell-rest" style={{ top: `${restGrayStart * 100}%` }} />
        )}
        {/* Resize handles: a corner plus the top edge on the first cell
         * (start), a corner plus the bottom edge on the last cell (end).
         * Right under another event, the top edge moves THAT event's end
         * instead (pushing later events back) — dragging down from the
         * line between two events means extending the upper one. A
         * selected event's edges win over an unselected neighbor's, though. */}
        {isFirstCellOfEvent &&
          event &&
          (topLineMovesUp && upEvent
            ? renderResizeHandle(upEvent.id, "end", "row", "timetable__resize-handle--edge-top")
            : renderResizeHandle(event.id, "start", "row", "timetable__resize-handle--edge-top"))}
        {isFirstCellOfEvent &&
          event &&
          (upEvent && isSel(upEvent) && !isSel(event)
            ? renderResizeHandle(upEvent.id, "end", undefined, "timetable__resize-handle--start")
            : renderResizeHandle(event.id, "start", undefined, "timetable__resize-handle--start"))}
        {isLastCellOfEvent &&
          event &&
          (
            [
              [undefined, ""],
              ["row", "timetable__resize-handle--edge-bottom"],
            ] as const
          ).map(([axis, cls]) =>
            bottomLineMovesDown && downEvent
              ? renderResizeHandle(downEvent.id, "start", axis, cls)
              : renderResizeHandle(event.id, "end", axis, cls)
          )}
      </div>
    );
  };

  return (
    <div className={"timetable" + (compact ? " timetable--compact" : "")}>
      <div className="timetable__grid" data-testid="timetable-grid" ref={gridRef}>
        {/* The table's top row, one cell wide: ⚙, 원타이머 and 되돌리기.
         * Dropped once the panel is minimized (compact). */}
        {!compact && (
        <div className="timetable__header">
          <button className="timetable__gear" onClick={() => setSettingsOpen((v) => !v)}>
            ⚙
          </button>
          {/* "원타이머", centered between ⚙ and 되돌리기, in the gear's gray. */}
          <span className="timetable__brand">원타이머</span>
          <button
            className={"timetable__undo" + (headerCompact ? " timetable__undo--icon-only" : "")}
            onClick={history.undo}
            disabled={!history.canUndo}
            aria-label="되돌리기"
            title="되돌리기"
          >
            {headerCompact ? "↩" : "↩ 되돌리기"}
          </button>
          {settingsOpen && (
            <div className="timetable__settings-pop">
              {/* Every change here applies immediately (onSettingsChange
               * fires straight from onChange) — no more Cancel/Save, and no
               * draft state to hold in between. */}
              {/* 시작/종료 stacked on the left, [기본적용] beside them. */}
              <div className="timetable__settings-times-row">
                <div className="timetable__settings-times">
                  <label className="timetable__settings-row">
                    시작
                    <select
                      className="timetable__time-select"
                      value={settings.startTime}
                      onChange={(e) => onSettingsChange({ ...settings, startTime: e.target.value })}
                    >
                      {HOUR_OPTIONS.map((hhmm) => (
                        <option key={hhmm} value={hhmm}>
                          {hhmm}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="timetable__settings-row">
                    종료
                    <select
                      className="timetable__time-select"
                      value={settings.endTime}
                      onChange={(e) => onSettingsChange({ ...settings, endTime: e.target.value })}
                    >
                      {HOUR_OPTIONS.map((hhmm) => (
                        <option key={hhmm} value={hhmm}>
                          {hhmm}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <button
                  type="button"
                  className="timetable__settings-toggle timetable__settings-apply"
                  onClick={() => onApplySettingsToAll(settings)}
                  title="지금 시작·종료 시간을 기본값으로 (기록이 있는 지난 날짜는 그대로)"
                >
                  기본적용
                </button>
              </div>
              <button
                type="button"
                className="timetable__settings-expand"
                onClick={() => setSettingsOptionsOpen((v) => !v)}
                aria-expanded={settingsOptionsOpen}
                aria-label={settingsOptionsOpen ? "옵션 접기" : "옵션 펼치기"}
              >
                {settingsOptionsOpen ? "▲" : "▼"}
              </button>
              {settingsOptionsOpen && (
                <div className="timetable__settings-actions">
                  <button
                    type="button"
                    className="timetable__settings-toggle"
                    onClick={onToggleDialNumbers}
                    aria-pressed={showDialNumbers}
                  >
                    숫자 {showDialNumbers ? "ON" : "OFF"}
                  </button>
                  <button
                    type="button"
                    className="timetable__settings-toggle"
                    onClick={onToggle24Hour}
                    title="24시간제 / 12시간제"
                  >
                    {use24Hour ? "24H" : "12H"}
                  </button>
                  <button
                    type="button"
                    className="timetable__settings-toggle"
                    onClick={onToggleElapsedBlur}
                    aria-pressed={elapsedBlur}
                  >
                    블러 {elapsedBlur ? "ON" : "OFF"}
                  </button>
                  <button
                    type="button"
                    className="timetable__settings-toggle"
                    onClick={onToggleShowSeconds}
                    aria-pressed={showSeconds}
                  >
                    초 {showSeconds ? "ON" : "OFF"}
                  </button>
                  <button
                    type="button"
                    className="timetable__settings-toggle"
                    onClick={onToggleRingQuarters}
                    aria-pressed={ringQuarters}
                  >
                    링 4등분 {ringQuarters ? "ON" : "OFF"}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
        )}
        <div className="timetable__rows-frame">
        <div
          className={"timetable__rows-window" + (windowRows ? " is-display" : "")}
          ref={rowsWindowRef}
          onScroll={windowRows ? updateMoreHours : undefined}
        >
        <div className="timetable__rows" style={rowsStyle}>
          {rows.map((row) => (
            <div className="timetable__row" key={row.hourLabel + row.slotIndices[0]}>
              <div className="timetable__hour-label">
                <span>{use24Hour ? row.hourLabel : hourLabel12(row.hourLabel)}</span>
              </div>
              {row.slotIndices.map((idx) => renderCell(slots[idx]))}
              {row.slotIndices.length === 1 && <div className="timetable__cell timetable__cell--empty" />}
            </div>
          ))}

          {/* Title overlay: one label per event, positioned by percentage
           * against the *whole* bounding box of cells it fills (all rows
           * are equal height, so row-index percentages line up exactly)
           * — never anchored to a single cell's DOM box. In compact mode
           * the panel is too narrow for readable titles, so this layer
           * switches to showing just a small red "O" mark for BIG-tagged
           * events (nothing at all for non-BIG ones) instead of hiding
           * entirely — see the compact branch below. */}
          <div className="timetable__label-layer">
            {!compact &&
              tagGroups.map((g) => (
                <div
                  key={g.ids[0]}
                  className="timetable__tag-group"
                  data-events={g.ids.join(" ")}
                  style={{
                    top: `${(g.first / (totalRows * 2)) * 100}%`,
                    // +1.5px: from the line above the first cell to the
                    // last cell's own bottom line.
                    height: `calc(${((g.last - g.first + 1) / (totalRows * 2)) * 100}% + 1.5px)`,
                  }}
                >
                  {/* The tag: a small box on the outline's top-left edge. */}
                  <span className="timetable__event-label-tag">{g.tag}</span>
                </div>
              ))}
            {eventLabelBoxes.map(({ key, span, first, last }) => {
              // Each hour row holds two 30-min cells, one above the other.
              const totalCells = totalRows * 2;
              const top = (first / totalCells) * 100;
              const height = ((last - first + 1) / totalCells) * 100;
              const boxStyle = { top: `${top}%`, height: `${height}%`, left: "0%", width: "100%" };

              // The compact layout's only labels were BIG marks — BIG is gone.
              if (compact) return null;

              // Font size grows with how many 30-min cells the event spans.
              const fontSize = titleFontSizeForCellCount(last - first + 1);

              return (
                <div
                  key={key}
                  className="timetable__event-label"
                  style={boxStyle}
                  // The first box anchors the length tip (see lengthTip).
                  data-event-label={span.event.id}
                >
                  {span.event.title && (
                    <span
                      className="timetable__event-label-title"
                      style={{ fontSize: `${fontSize}px`, color: span.event.textColor }}
                    >
                      {span.event.title}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Elapsed-time gray mask — ONE continuous overlay from the top
           * of the schedule down to the exact same nowLineTopPercent used
           * by the red line below, so the two boundaries are always
           * pixel-aligned (never computed separately). backdrop-filter
           * desaturates whatever color is underneath (event blocks,
           * REST, etc) rather than painting over it, which is what makes
           * a line passing through the MIDDLE of an event correctly gray
           * only its elapsed top portion while the event's own colored
           * cells/structure stay completely intact underneath. */}
          {showNowLine && (
            <div
              className={"timetable__elapsed-mask" + (elapsedBlur ? " timetable__elapsed-mask--glass" : "")}
              style={{ height: `${nowLineTopPercent}%` }}
            />
          )}
          {/* A day that's already over is all "elapsed" — the same gray
           * layer covers the whole schedule. */}
          {isPast && <div className="timetable__elapsed-mask" style={{ height: "100%" }} />}

          {/* Current-time indicator: a single continuous horizontal line
           * crossing BOTH 30-minute columns (never a per-cell/per-column
           * fill), positioned by percentage against the whole rows box —
           * same technique as the label layer above, just driven by
           * continuous nowExt instead of a row index. pointer-events:none
           * (see CSS) so it never blocks clicking/dragging/resizing. */}
          {showNowLine && (
            <div className="timetable__now-line" style={{ top: `${nowLineTopPercent}%` }}>
              {/* Starts at the hour-label column's own left edge. */}
              <span className="timetable__now-line-dot" />
              <span className="timetable__now-line-track" />
            </div>
          )}
        </div>
        </div>
        {windowRows && moreHours.above && <div className="timetable__more timetable__more--above" aria-hidden="true">▲</div>}
        {windowRows && moreHours.below && <div className="timetable__more timetable__more--below" aria-hidden="true">▼</div>}
        </div>
      </div>

      {/* Compact/minimized layout only — see hoverPreview above. Fixed
       * positioning follows the cursor directly rather than anchoring to
       * a cell's own box, so it never gets clipped by the narrow panel's
       * overflow:hidden cells. Centered directly under the cursor
       * (translateX(-50%) in CSS) rather than offset to a corner. */}
      {compact && hoverPreview && (
        <div
          className="timetable__hover-preview"
          style={{ left: hoverPreview.x, top: hoverPreview.y + 16 }}
        >
          {hoverPreview.title}
        </div>
      )}

      {lengthTip && (
        <div className="timetable__hover-preview" style={{ left: lengthTip.x, top: lengthTip.y }}>
          {lengthTip.text}
        </div>
      )}

      {editorTarget && (
        <EventEditor
          // Always pass the LIVE stored copy once it exists in day.events,
          // not the frozen snapshot captured at open-time — every field now
          // applies immediately, so the editor must reflect each commit
          // right away (e.g. a second REST +5 click needs to see the
          // restMinutes the first click just saved).
          event={day.events.find((e) => e.id === editorTarget.id) ?? editorTarget}
          anchor={editorAnchor}
          dayTags={[...new Set(day.events.flatMap((e) => (e.tag ? [e.tag] : [])))]}
          onChange={(candidate) => commitEvent(candidate)}
          onClose={() => setEditorTarget(null)}
        />
      )}

      {tagPopup &&
        (() => {
          const tagged = day.events.filter((e) => tagPopup.ids.includes(e.id));
          // Their tag, if they all have the same one.
          const common = tagged.every((e) => e.tag === tagged[0]?.tag) ? tagged[0]?.tag : undefined;
          const dayTags = [...new Set(day.events.flatMap((e) => (e.tag ? [e.tag] : [])))];
          const setTags = (tag: string | undefined) => {
            if (!tagUndoPushedRef.current) pushUndoSnapshot(day.events);
            tagUndoPushedRef.current = true;
            onDayChange((prev) => ({
              ...prev,
              events: prev.events.map((e) => (tagPopup.ids.includes(e.id) ? { ...e, tag } : e)),
            }));
          };
          return (
            <div
              className="event-editor"
              style={{
                left: Math.min(tagPopup.x, window.innerWidth - 300),
                top: Math.min(tagPopup.y, window.innerHeight - 60),
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape" || e.key === "Enter") {
                  e.stopPropagation();
                  setTagPopup(null);
                }
              }}
            >
              <TagField tag={common} dayTags={dayTags} onChange={setTags} />
              {/* Takes the tags off all of them at once. */}
              {tagged.some((e) => e.tag) && (
                <button
                  type="button"
                  className="event-editor__tag-clear"
                  onClick={() => {
                    setTags(undefined);
                    setTagPopup(null);
                  }}
                >
                  태그 삭제
                </button>
              )}
            </div>
          );
        })()}
    </div>
  );
}
