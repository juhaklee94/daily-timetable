import { useEffect, useRef, useState } from "react";
import { TimeTimer } from "./components/TimeTimer/TimeTimer";
import { Timetable } from "./components/Timetable/Timetable";
import { FullCalendar } from "./components/FullCalendar/FullCalendar";
import { CalendarDateTitle, CalendarDayNav } from "./components/FullCalendar/CalendarDateTitle";
import { MemoBox } from "./components/MemoBox/MemoBox";
import { Big3Box } from "./components/Big3Box/Big3Box";
import { useCurrentTime } from "./hooks/useCurrentTime";
import { useDayData } from "./hooks/useDayData";
import { useDateEvents } from "./hooks/useDateEvents";
import { logicalTodayISO } from "./utils/logicalToday";
import {
  dateToISO,
  isoToDate,
  formatClock12,
  formatHHmm,
} from "./utils/time";
import { applyIntensity, mixWithWhite } from "./utils/colorIntensity";
import { BASE_RED, BASE_GRAY } from "./types";
import { useUndoHistory, useUndoShortcuts } from "./hooks/useUndoHistory";
import "./App.css";

// The C panel (Time Box) is resizable by dragging the handle on its left
// edge. This used to be a single continuous range (110px-340px) where
// crossing the 225px midpoint immediately flipped into the "minimized"
// layout — but that made minimizing feel accidental (a tiny extra drag
// past 225 and the whole panel changed). The two numbers below are
// EXACTLY the same two values the old single-range design already used
// (340 the max/default width, 225 the old flip point, 110 the old hard
// floor) — nothing new was invented, they've just been split into two
// separate roles:
//   - TIMEBOX_MAX_WIDTH / TIMEBOX_HOLD_WIDTH: the resizable range of the
//     NORMAL layout. Dragging within here behaves exactly as before.
//     Once the panel reaches TIMEBOX_HOLD_WIDTH (the old flip point) it
//     simply stops shrinking any further — the visible panel holds at
//     that width no matter how much farther inward the pointer moves.
//   - TIMEBOX_MINIMIZE_WIDTH: the old hard floor of the whole range. The
//     pointer's raw, un-clamped-to-the-hold position keeps being tracked
//     underneath the held panel, and only once THAT raw position would
//     have reached this old floor does the existing minimized layout
//     actually activate — i.e. the same distance the old design already
//     used to span its whole range (340→110) is now the extra "hold zone"
//     drag distance required after reaching the hold width.
const TIMEBOX_MAX_WIDTH = 340;
// Both this and TIMEBOX_HEADER_COMPACT_WIDTH below were lowered by ~30%
// from their original values (225 → 158, 295 → 207) per request, once the
// header itself (Time Box title font-size, gear/되돌리기 padding, the
// current-time readout size) was shrunk to free up room — the two numbers
// have to move together: TIMEBOX_HOLD_WIDTH is the floor the panel holds
// at before snapping to the fully-minimized layout, so if it weren't also
// lowered, TIMEBOX_HEADER_COMPACT_WIDTH could never actually be reached
// (the panel would jump straight from "full header" to "fully minimized"
// without ever passing through the in-between "compact header" width).
const TIMEBOX_HOLD_WIDTH = 158;
// The header's own content ("Time Box" + gear + the current-time
// readout + 되돌리기) stops fitting on one line before the panel reaches
// TIMEBOX_HOLD_WIDTH. Measured live in the browser: padding 16 + title
// group 69.4 + 되돌리기 66.2 + gaps 8 + the widest time ("12:59", 64.6)
// = 224px in 24-hour mode; in 12-hour mode the "AM"/"PM" (18.3px) hangs
// off the centered digits' right, so the digits' stretch needs that much
// on both sides: 261px. 265px is that measurement's safety margin, so the
// clock never runs into 되돌리기 in either mode.
const TIMEBOX_HEADER_COMPACT_WIDTH = 265;
// The "30 mins" column headers wrap to two lines even earlier — measured
// live at 162px (wraps) / 164px (single line) — independent of
// TIMEBOX_HEADER_COMPACT_WIDTH above (a different element, the grid's own
// column headers, not the header row) and of the fully-minimized
// `compact` prop (which already shows "30" but only much later). 168px
// is that measurement's safety margin.
const TIMEBOX_COLHEADER_COMPACT_WIDTH = 168;
// Dragging the panel narrower than this puts the Time Box away (hides it).
const TIMEBOX_MINIMIZE_WIDTH = 110;

// The Time Box width last set (by dragging) in a full-screen window —
// the default whenever the window is full screen (see App below).
const TIMEBOX_FULL_WIDTH_KEY = "dtb:timeboxFullWidth";
const isFullWindow = () => window.innerWidth >= window.screen.availWidth - 16;
function loadFullWidth(): number | null {
  try {
    const v = Number(localStorage.getItem(TIMEBOX_FULL_WIDTH_KEY));
    return v > 0 ? Math.min(TIMEBOX_MAX_WIDTH, v) : null;
  } catch {
    return null;
  }
}

/** The Time Box width the window size calls for: the remembered
 * full-screen width in a full-screen window, TIMEBOX_COLHEADER_COMPACT_WIDTH
 * (just narrow enough for "30 mins" to read "30") at half the screen or
 * less, and in between the two, a smooth blend — so shrinking the window
 * gradually narrows the panel, and snapping to half screen lands on it. */
/** A phone held sideways (iPhone 13 Pro: 844 x 390): its own layout
 * (App.css) — a half-width Time Box showing 11 hours around now. */
const PHONE_LANDSCAPE = "(orientation: landscape) and (max-height: 500px)";
const PHONE_TIMEBOX_WIDTH = 170;
/** Held upright (390 x 844): the Time Box is a strip under the dial. */
const PHONE_PORTRAIT = "(orientation: portrait) and (max-width: 600px)";
const isPhoneLandscape = () => window.matchMedia?.(PHONE_LANDSCAPE).matches ?? false;
/** How many hours the phone's display-only Time Box shows, or undefined
 * off a phone (the whole day, editable). */
const phoneVisibleHours = () =>
  isPhoneLandscape() ? 11 : window.matchMedia?.(PHONE_PORTRAIT).matches ? 7 : undefined;

function widthForWindow(): number {
  if (isPhoneLandscape()) return PHONE_TIMEBOX_WIDTH;
  const full = loadFullWidth() ?? TIMEBOX_MAX_WIDTH;
  if (isFullWindow()) return full;
  const half = window.screen.availWidth / 2;
  const t = Math.min(1, Math.max(0, (window.innerWidth - half) / half));
  return Math.round(TIMEBOX_COLHEADER_COMPACT_WIDTH + t * (full - TIMEBOX_COLHEADER_COMPACT_WIDTH));
}

function App() {
  const [selectedDate, setSelectedDate] = useState<string>(() => logicalTodayISO());
  const now = useCurrentTime(1000);
  // The RAW pointer-implied width — keeps changing with every pixel of
  // drag, even while the panel is visually held at TIMEBOX_HOLD_WIDTH
  // (see timeboxVisibleWidth below). This is the value that actually
  // decides when minimized mode activates; the rendered panel width is
  // always derived from it, never stored separately.
  const [timeboxRawWidth, setTimeboxRawWidth] = useState(widthForWindow);
  // Turning the phone re-lays the page out (see the resize listener below).
  const [visibleHours, setVisibleHours] = useState(phoneVisibleHours);
  // The Time Box panel put away (see the corner ┛ buttons).
  const [timeboxHidden, setTimeboxHidden] = useState(false);

  // The panel B / main-timer growth and the column-header compacting
  // all key off this ONE derived width — never off timeboxRawWidth
  // directly. Locked at
  // TIMEBOX_HOLD_WIDTH throughout the hold zone (past which the panel is
  // put away — see handleResizeStart).
  const timeboxVisibleWidth = Math.min(TIMEBOX_MAX_WIDTH, Math.max(TIMEBOX_HOLD_WIDTH, timeboxRawWidth));
  // See TIMEBOX_HEADER_COMPACT_WIDTH above — this fires earlier than
  // TIMEBOX_HOLD_WIDTH, while the panel is still in
  // its normal continuously-resizable range, well before the hold zone.
  const isTimeboxHeaderCompact = timeboxVisibleWidth <= TIMEBOX_HEADER_COMPACT_WIDTH;

  // Still freely draggable at any window size, but resizing the window
  // resets the panel to the width that window size calls for (see
  // widthForWindow) — a width set in a full-screen window is remembered
  // as the full-screen one.
  useEffect(() => {
    const onResize = () => {
      const w = widthForWindow();
      setTimeboxRawWidth(w);
      setVisibleHours(phoneVisibleHours());
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // The resize handle between the panels also puts the Time Box away and
  // brings it back: dragged narrow enough, the panel hides (only for real
  // once the mouse is let go — dragging back brings it right out again);
  // while hidden, the handle stays at the right edge, and a plain click on
  // it (or dragging it out) brings the panel back.
  const handleResizeStart = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const wasHidden = timeboxHidden;
    // The width the panel comes back at if this ends hidden or is a click.
    const savedWidth = Math.max(TIMEBOX_HOLD_WIDTH, timeboxRawWidth);
    const startRawWidth = wasHidden ? 0 : timeboxRawWidth;
    let lastRaw = startRawWidth;
    let hiddenNow = wasHidden;
    let moved = false;
    const stop = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
    const onMove = (moveEvent: MouseEvent) => {
      if (Math.abs(moveEvent.clientX - startX) > 3) moved = true;
      if (!moved) return;
      const nextRaw = startRawWidth + (startX - moveEvent.clientX);
      // Only clamped at the top (can't imply a wider-than-default panel)
      // and at 0 (a width can't go negative) — the panel itself is held
      // at TIMEBOX_HOLD_WIDTH while the pointer goes on past it.
      const clampedRaw = Math.min(TIMEBOX_MAX_WIDTH, Math.max(0, nextRaw));
      hiddenNow = clampedRaw <= TIMEBOX_MINIMIZE_WIDTH;
      setTimeboxHidden(hiddenNow);
      if (hiddenNow) return;
      setTimeboxRawWidth(clampedRaw);
      lastRaw = clampedRaw;
    };
    const onUp = () => {
      stop();
      if (!moved) {
        // A click: brings a hidden panel back; otherwise nothing.
        if (wasHidden) setTimeboxHidden(false);
        return;
      }
      if (hiddenNow) {
        setTimeboxRawWidth(savedWidth);
        return;
      }
      if (isFullWindow()) {
        try {
          localStorage.setItem(TIMEBOX_FULL_WIDTH_KEY, String(lastRaw));
        } catch {
          // Storage unavailable — the width just isn't remembered.
        }
      }
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  };
  const {
    day,
    updateDay,
    updateDayByDate,
    globalSettings,
    updateDaySettings,
    applySettingsAsDefault,
    toggleShowDialNumbers,
    toggleUse24Hour,
    toggleElapsedBlur,
    toggleShowSeconds,
    toggleRingQuarters,
    effectiveSettings,
  } = useDayData(selectedDate);

  // One undo/redo history for the day's events, shared by the Time Box
  // (되돌리기) and the main timer's title edits; ⌘Z / ⌘⇧Z drive it too.
  const history = useUndoHistory(day, updateDay);
  useUndoShortcuts(history);

  // Panel B mode: 'timer' (default) or 'calendar' (Full Calendar). Both
  // are ALWAYS mounted (see the render below) — this only toggles which
  // one is visible, so switching never destroys/reinitializes the
  // Timer's own state (active event, remaining time, REST, etc).
  const [centerMode, setCenterMode] = useState<"timer" | "calendar">("timer");

  // The mini calendar popup (bottom-left icon) and Full Calendar (Panel
  // B) share the same "currently viewed" year/month, per spec — lifted
  // up here rather than owned by either component individually.
  const initialViewDate = new Date(selectedDate);
  const [calendarViewYear, setCalendarViewYear] = useState(initialViewDate.getFullYear());
  const [calendarViewMonth, setCalendarViewMonth] = useState(initialViewDate.getMonth());
  const onCalendarViewChange = (year: number, month: number) => {
    setCalendarViewYear(year);
    setCalendarViewMonth(month);
  };

  // Full Calendar's DateEvents — entirely separate data from Time Box's
  // EventItem (see useDateEvents.ts / DataStore.getDateEvents).
  const { dateEvents, addDateEvent, updateDateEvent, deleteDateEvent } = useDateEvents();

  // Clicking anywhere that ISN'T the calendar panel itself — including
  // the page's own outer background outside the whole app card, not
  // just the empty space inside panel B — exits Full Calendar mode back
  // to Timer mode. Document-level (same pattern the old mini-calendar-
  // popup close handler used) rather than a plain onClick on
  // .app-calendar-mode, since that div's own box doesn't cover the
  // areas outside it. The "✕" button still works too. Clicks inside the
  // Time Box (panel C) are excluded so it stays usable alongside it, and so
  // is the resize handle, which shows the Time Box again right here in the
  // calendar.
  useEffect(() => {
    if (centerMode !== "calendar") return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (target?.closest(".full-cal, .panel--c, .app-resize-handle")) return;
      setCenterMode("timer");
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [centerMode]);

  // Opening PLAN/SLEEP puts the Time Box away (the resize handle still
  // brings it back there); going back to the timer restores it as it was.
  const hiddenBeforeCalendarRef = useRef(false);
  useEffect(() => {
    if (centerMode === "calendar") {
      setTimeboxHidden((hidden) => {
        hiddenBeforeCalendarRef.current = hidden;
        return true;
      });
      return () => setTimeboxHidden(hiddenBeforeCalendarRef.current);
    }
  }, [centerMode]);

  // One day back / forward (‹ › beside Today, and the ← / → keys).
  const changeSelectedDay = (delta: number) => {
    const d = isoToDate(selectedDate);
    d.setDate(d.getDate() + delta);
    setSelectedDate(dateToISO(d));
    onCalendarViewChange(d.getFullYear(), d.getMonth());
  };

  // On the main (Timer) panel, ← / → step to the previous / next day (the
  // calendar has its own arrow keys) — not while typing or with a
  // modifier key held.
  useEffect(() => {
    if (centerMode !== "timer") return;
    const onKeyDown = (e: KeyboardEvent) => {
      const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
      if (!step || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const active = document.activeElement;
      if (
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        active instanceof HTMLSelectElement ||
        (active instanceof HTMLElement && active.isContentEditable)
      )
        return;
      e.preventDefault();
      changeSelectedDay(step);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const goToToday = () => {
    const iso = logicalTodayISO();
    const t = isoToDate(iso);
    setSelectedDate(iso);
    onCalendarViewChange(t.getFullYear(), t.getMonth());
  };

  // Yesterday stays "today" while its schedule runs on past midnight.
  const today = logicalTodayISO(now);
  const isToday = selectedDate === today;
  const isPast = selectedDate < today;

  // The red used everywhere (elapsed gauge, active timer fill, BIG
  // highlight) is a single CSS variable, so scaling its intensity just
  // means re-setting that one variable at the root — every existing
  // var(--color-red) reference picks it up automatically.
  useEffect(() => {
    document.documentElement.style.setProperty(
      "--color-red",
      applyIntensity(BASE_RED, globalSettings.redIntensity)
    );
  }, [globalSettings.redIntensity]);

  // Same mechanism as red, for var(--color-gray-event) — the Time Box's
  // elapsed-time overlay / REST fill. Panel B's own Timer-mode background
  // (--color-panel-bg, used by App.css .app-timer-mode) is derived from
  // this SAME base gray — so the slider still moves both together and
  // they can never drift into unrelated hues — but blended 60% toward
  // white, since the elapsed-time overlay is only ever seen at its own
  // 0.4 opacity (see Timetable.css .timetable__elapsed-mask) while the
  // panel background is fully opaque; without this the opaque panel
  // reads noticeably darker/more saturated than that translucent overlay
  // even though both reference the identical hex.
  useEffect(() => {
    const gray = applyIntensity(BASE_GRAY, globalSettings.grayIntensity);
    document.documentElement.style.setProperty("--color-gray-event", gray);
    document.documentElement.style.setProperty("--color-panel-bg", mixWithWhite(gray, 0.6));
  }, [globalSettings.grayIntensity]);

  return (
    <div className="app-shell">
      <div
        className="app-grid"
        style={{ gridTemplateColumns: timeboxHidden ? "minmax(0, 1fr) 6px" : `minmax(0, 1fr) 6px ${timeboxVisibleWidth}px` }}
      >
        <section className="panel panel--b">
          {/* Both modes are ALWAYS mounted — only visibility toggles via
           * CSS (display:none), so switching to Calendar mode and back
           * never unmounts/remounts the Timer, which would otherwise
           * reset any of its internal state. */}
          <div
            className="app-timer-mode"
            style={centerMode === "timer" ? undefined : { display: "none" }}
          >
            {/* Same date title, at the same spot, as Full Calendar's own
             * header — clicking it opens the calendar (and clicking the
             * calendar's one closes it again). */}
            <div className="full-cal full-cal--title-only">
              <div className="full-cal__header">
                <div className="full-cal__title-group">
                  <div className="full-cal__title-stack">
                    <CalendarDateTitle date={selectedDate} onClick={() => setCenterMode("calendar")} label="달력 열기" />
                    <CalendarDayNav
                      onPrev={() => changeSelectedDay(-1)}
                      onToday={goToToday}
                      onNext={() => changeSelectedDay(1)}
                    />
                  </div>
                </div>
                {/* The current time, centered between the date and ‹ Today ›. */}
                <span className="app-now-time">
                  {/* "14:05", or "2:05 PM" — the Time Box's 24H/12H setting. */}
                  {globalSettings.use24Hour ? (
                    formatHHmm(now.getHours() * 60 + now.getMinutes())
                  ) : (
                    <span className="app-now-time__clock">
                      {formatClock12(now.getHours() * 60 + now.getMinutes()).time}
                      <span className="app-now-time__ampm">{formatClock12(now.getHours() * 60 + now.getMinutes()).ampm}</span>
                    </span>
                  )}
                </span>
              </div>
            </div>
            {/* A free note for the day, right of the current time. */}
            <textarea
              className="app-note"
              aria-label="메모"
              placeholder="NOTE"
              spellCheck={false}
              value={day.note ?? ""}
              onChange={(e) => {
                const note = e.target.value;
                updateDay((prev) => ({ ...prev, note }));
              }}
            />
            <Big3Box
              lines={day.big3Notes ?? []}
              onChange={(big3Notes) => updateDay((prev) => ({ ...prev, big3Notes }))}
            />
            <MemoBox
              memo={day.memo ?? ""}
              onChange={(memo) => updateDay((prev) => ({ ...prev, memo }))}
            />
            <TimeTimer
              day={day}
              settings={effectiveSettings}
              now={now}
              isToday={isToday}
              isPast={isPast}
              showDialNumbers={globalSettings.showDialNumbers}
              onDayChange={updateDay}
              onPushUndo={history.push}
              showSeconds={globalSettings.showSeconds}
              ringWhite={globalSettings.ringWhite}
              ringQuarters={globalSettings.ringQuarters}
              // MEMO off: no box to keep clear of — the list goes back to
              // its plain spot along the bottom.
            />
          </div>

          <div
            className="app-calendar-mode"
            style={centerMode === "calendar" ? undefined : { display: "none" }}
          >
            {/* The old "✕" close button is gone — clicking anywhere
             * outside the calendar panel (see the document-level
             * mousedown effect above), or clicking its date title, goes
             * back to Timer mode. */}
            <FullCalendar
              viewYear={calendarViewYear}
              viewMonth={calendarViewMonth}
              onViewChange={onCalendarViewChange}
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
              day={day}
              onUpdateAnyDayData={updateDayByDate}
              dateEvents={dateEvents}
              onAddDateEvent={addDateEvent}
              onUpdateDateEvent={updateDateEvent}
              onDeleteDateEvent={deleteDateEvent}
              onTitleClick={() => setCenterMode("timer")}
            />
          </div>
        </section>

        {/* Drag handle for the C panel's width — dragging it left/right
         * directly updates timeboxRawWidth (see timeboxVisibleWidth); the B
         * panel's own 1fr column absorbs whatever width this gives up or
         * takes back. */}
        <div
          className={"app-resize-handle" + (timeboxHidden ? " app-resize-handle--collapsed" : "")}
          title={timeboxHidden ? "Time Box 보이기" : undefined}
          onMouseDown={handleResizeStart}
          role="separator"
          aria-orientation="vertical"
          aria-label="Time Box 너비 조절"
        />

        {/* Hidden (not unmounted) while the Time Box is put away, so it
         * keeps its own state. */}
        <section className="panel panel--c" style={timeboxHidden ? { display: "none" } : undefined}>
          <Timetable
            day={day}
            settings={effectiveSettings}
            visibleHours={visibleHours}
            onSettingsChange={updateDaySettings}
            onApplySettingsToAll={applySettingsAsDefault}
            eventColorIntensity={globalSettings.eventColorIntensity}
            showDialNumbers={globalSettings.showDialNumbers}
            onToggleDialNumbers={toggleShowDialNumbers}
            use24Hour={globalSettings.use24Hour}
            onToggle24Hour={toggleUse24Hour}
            elapsedBlur={globalSettings.elapsedBlur}
            onToggleElapsedBlur={toggleElapsedBlur}
            showSeconds={globalSettings.showSeconds}
            onToggleShowSeconds={toggleShowSeconds}
            ringQuarters={globalSettings.ringQuarters}
            onToggleRingQuarters={toggleRingQuarters}
            onDayChange={updateDay}
            history={history}
            now={now}
            isToday={isToday}
            isPast={isPast}
            compact={false}
            headerCompact={isTimeboxHeaderCompact}
          />
        </section>
      </div>
    </div>
  );
}

export default App;
