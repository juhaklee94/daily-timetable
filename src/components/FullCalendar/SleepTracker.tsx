import { useEffect, useRef, useState } from "react";
import { ampmOf, sleepHours, type SleepSpan } from "../../utils/sleep";
import { isoToDate } from "../../utils/time";

/** Without any night this month, the columns run 7PM to 7PM — in hours
 * from the wake-up day's midnight (see SleepSpan). */
const DEFAULT_HOURS = { from: -5, to: 19 };
/** Empty columns kept before the earliest bedtime and after the latest
 * wake-up. */
const MARGIN_HOURS = 2;
/** Dragging snaps to half hours. */
const SNAP_MINUTES = 30;

type HourRange = { from: number; to: number };

/** The month's columns: from 2 hours before its earliest bedtime to 2
 * hours after its latest wake-up, in whole hours. */
function hourRange(nights: SleepSpan[]): HourRange {
  if (nights.length === 0) return DEFAULT_HOURS;
  const bed = Math.min(...nights.map((n) => n.bed));
  const wake = Math.max(...nights.map((n) => n.wake));
  return { from: Math.floor(bed / 60) - MARGIN_HOURS, to: Math.ceil(wake / 60) + MARGIN_HOURS };
}

/** A night's color, by its bedtime alone against the bedtime goal (the
 * earlier goal): on it or earlier, the full red; to 2.5h past it, fading
 * into the timer's gray; to 5h past it, darkening into a 70% black, which
 * stays from then on. */
const GRAY_LATE = 150; // minutes past the bedtime goal
const DARKEST_LATE = 300;
const LATE_BED_COLOR = "color-mix(in srgb, #000 70%, #fff)";
function barColor(bed: number, goals: number[]): string {
  if (goals.length === 0) return "var(--color-gray-event)";
  const late = bed - Math.min(...goals) * 60;
  if (late <= GRAY_LATE) {
    const share = 100 - (100 * Math.max(0, late)) / GRAY_LATE;
    return `color-mix(in srgb, var(--color-red) ${share}%, var(--color-gray-event))`;
  }
  const dark = 100 * Math.min(1, (late - GRAY_LATE) / (DARKEST_LATE - GRAY_LATE));
  return `color-mix(in srgb, ${LATE_BED_COLOR} ${dark}%, var(--color-gray-event))`;
}

/** Weekday names, Sunday first (Date.getDay order). */
const WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

/** The day of the month before `iso`'s — 31 for a 1st after July. */
function prevDay(iso: string): number {
  const d = isoToDate(iso);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1).getDate();
}

const clockHour = (h: number) => ((h % 24) + 24) % 24;

/** The pointer's minute on a row's line, snapped and kept on the columns. */
function minuteAt(line: HTMLElement, clientX: number, range: HourRange): number {
  const rect = line.getBoundingClientRect();
  const start = range.from * 60;
  const total = (range.to - range.from) * 60;
  const raw = start + ((clientX - rect.left) / rect.width) * total;
  const snapped = Math.round(raw / SNAP_MINUTES) * SNAP_MINUTES;
  return Math.min(Math.max(snapped, start), start + total);
}

export interface SleepTrackerDay {
  iso: string;
  day: number;
  night: SleepSpan | null;
}

/** A drag on one row: `fixed` stays put while `pos` follows the pointer —
 * the night runs between the two, whichever way round. A new night starts
 * with both at the pointer; resizing an edge fixes the other one. */
interface Drag {
  iso: string;
  fixed: number;
  pos: number;
  resizing: boolean;
  line: HTMLElement;
  /** The columns as they were when the drag started, kept until it ends. */
  range: HourRange;
}

const spanOf = (d: Drag): SleepSpan | null =>
  d.pos === d.fixed ? null : { bed: Math.min(d.fixed, d.pos), wake: Math.max(d.fixed, d.pos) };

/** 수면 mode: a month's nights as a sleep-tracker sheet — one row per day,
 * the night before it drawn as a bar across the hour columns, and its
 * length at the end of the row. Nights are set by hand: drag across a row
 * to draw one, or drag a bar's left / right edge to change it (down to
 * nothing removes it), in half hours. */
export function SleepTracker({
  days,
  today,
  selectedDate,
  onPick,
  onChange,
  goals,
  onToggleGoal,
}: {
  days: SleepTrackerDay[];
  today: string;
  selectedDate: string;
  onPick: (iso: string) => void;
  onChange: (iso: string, night: SleepSpan | null) => void;
  /** Target hours (up to two), picked on the hour labels: their numbers
   * turn red and a dashed guide runs down their line. */
  goals: number[];
  onToggleGoal: (hour: number) => void;
}) {
  const [drag, setDragState] = useState<Drag | null>(null);
  // The window listeners (below) read the drag and onChange through refs.
  const dragRef = useRef<Drag | null>(null);
  const setDrag = (d: Drag | null) => {
    dragRef.current = d;
    setDragState(d);
  };
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  const range = drag?.range ?? hourRange(days.flatMap((d) => (d.night ? [d.night] : [])));
  const hours = Array.from({ length: range.to - range.from }, (_, i) => range.from + i);
  const n = hours.length;
  const axisStart = range.from * 60;
  const axisMinutes = n * 60;

  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const pos = minuteAt(d.line, e.clientX, d.range);
      if (pos !== d.pos) setDrag({ ...d, pos });
    };
    const onUp = () => {
      const d = dragRef.current;
      setDrag(null);
      if (!d) return;
      const span = spanOf(d);
      // A plain click on an empty row draws nothing.
      if (span || d.resizing) onChangeRef.current(d.iso, span);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [dragging]);

  const startDraw = (iso: string, e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const pos = minuteAt(e.currentTarget, e.clientX, range);
    setDrag({ iso, fixed: pos, pos, resizing: false, line: e.currentTarget, range });
  };
  const startResize = (iso: string, night: SleepSpan, edge: "bed" | "wake", e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const line = e.currentTarget.closest<HTMLElement>(".sleep-track__line");
    if (!line) return;
    const fixed = edge === "bed" ? night.wake : night.bed;
    setDrag({ iso, fixed, pos: night[edge], resizing: true, line, range });
  };

  return (
    <div
      className={"sleep-track" + (dragging ? " is-dragging" : "")}
      style={
        {
          "--sleep-cols": `38px repeat(${n}, minmax(0, 1fr)) 6px 38px`,
          "--sleep-hours": n,
        } as React.CSSProperties
      }
    >
      {/* Until both goals (bedtime and wake-up) are set, the hour row
       * blinks (see .is-unset). */}
      <div className={"sleep-track__head" + (goals.length < 2 ? " is-unset" : "")}>
        <span className="sleep-track__count-head" style={{ gridColumn: n + 3, gridRow: 1 }}>
          시간(H)
        </span>
        <span className="sleep-track__hour" style={{ gridColumn: 1, gridRow: 1 }} />
        {/* Each hour's number sits on its own line — the left edge of its
         * column — and the last line (the right edge) gets one too. */}
        {[...hours, range.to].map((h, i) => (
          <span
            key={h}
            className={"sleep-track__hour" + (i === n ? " sleep-track__hour--end" : "")}
            style={{ gridColumn: i === n ? n + 1 : i + 2, gridRow: 1 }}
          >
            <button
              type="button"
              className={"sleep-track__hour-num" + (goals.includes(h) ? " is-goal" : "")}
              onClick={() => onToggleGoal(h)}
            >
              {clockHour(h) % 12 === 0 ? 12 : clockHour(h) % 12}
              {/* What a click does, shown on hover. */}
              <span className="sleep-track__tip">목표 수면시간 설정</span>
            </button>
            {/* The half hour after it (a goal at :30): a dot in the middle
             * of the column. */}
            {i < n && (
              <button
                type="button"
                className={"sleep-track__half" + (goals.includes(h + 0.5) ? " is-goal" : "")}
                onClick={() => onToggleGoal(h + 0.5)}
                aria-label={`${clockHour(h) % 12 === 0 ? 12 : clockHour(h) % 12}:30`}
              >
                <span className="sleep-track__tip">목표 수면시간 설정</span>
              </button>
            )}
          </span>
        ))}
      </div>

      <div className="sleep-track__rows">
        {/* The selected day's red box, on top of everything (bars, grid,
         * guides) — rows are equal height, so it's placed by index. */}
        {days.some((d) => d.iso === selectedDate) && (
          <div
            className="sleep-track__selected"
            style={{
              // Its 2px edges centered on the table's 1px lines: the one
              // above the row (the previous row's bottom border) and its own.
              top: `calc(${(days.findIndex((d) => d.iso === selectedDate) / days.length) * 100}% - 1.5px)`,
              height: `calc(${100 / days.length}% + 2px)`,
            }}
          />
        )}
        {/* The goals' guide lines, over every row's hour columns. */}
        <div className="sleep-track__guides">
          <div style={{ gridColumn: `2 / ${n + 2}`, position: "relative" }}>
            {goals
              .filter((h) => h >= range.from && h <= range.to)
              .map((h) => (
                <span
                  key={h}
                  className="sleep-track__guide"
                  // Right on that hour's grid line: past the line's 1px left
                  // border, the hours split the remaining width (see
                  // .sleep-track__line).
                  style={{ left: `calc((100% - 1px) * ${(h - range.from) / n})` }}
                />
              ))}
          </div>
        </div>
        {days.map(({ iso, day, night: saved }) => {
          const night = drag?.iso === iso ? spanOf(drag) : saved;
          const barFrom = night ? Math.max(night.bed, axisStart) : 0;
          const barTo = night ? Math.min(night.wake, axisStart + axisMinutes) : 0;
          return (
            <div
              key={iso}
              className="sleep-track__row"
              onClick={() => onPick(iso)}
            >
              <span className={"sleep-track__day" + (iso === today ? " is-today" : "")}>
                {/* "25–26" — the night's two dates. */}
                {`${prevDay(iso)}–${day}`}
                {/* The wake-up day's weekday, shown right away on hover. */}
                <span className="sleep-track__tip">{WEEKDAYS[isoToDate(iso).getDay()]}</span>
              </span>
              <div
                className="sleep-track__line"
                style={{ gridColumn: `2 / ${n + 2}` }}
                onPointerDown={(e) => startDraw(iso, e)}
              >
                {/* On each hour's line, the same ↔ cursor as a bar's edges
                 * — a new night drawn from there starts on the hour. */}
                {[...hours, range.to].map((h, i) => (
                  <span
                    key={h}
                    className="sleep-track__hour-hit"
                    style={{ left: `calc(${(i / n) * 100}% - 5px)` }}
                  />
                ))}
                {night && barTo > barFrom && (
                  <div
                    className="sleep-track__bar"
                    style={{
                      left: `${((barFrom - axisStart) / axisMinutes) * 100}%`,
                      width: `${((barTo - barFrom) / axisMinutes) * 100}%`,
                      // By bedtime: red, then gray, then darker — all
                      // gray until a goal is set.
                      background: barColor(night.bed, goals),
                    }}
                    // The bar's middle does nothing — only its edges drag.
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    {/* "11PM-7AM", shown right away on hover. */}
                    <span className="sleep-track__tip">{`${ampmOf(night.bed)}-${ampmOf(night.wake)}`}</span>
                    <span
                      className="sleep-track__handle sleep-track__handle--bed"
                      onPointerDown={(e) => startResize(iso, night, "bed", e)}
                    />
                    <span
                      className="sleep-track__handle sleep-track__handle--wake"
                      onPointerDown={(e) => startResize(iso, night, "wake", e)}
                    />
                  </div>
                )}
              </div>
              <span className="sleep-track__count" style={{ gridColumn: n + 3 }}>
                {night ? sleepHours(night.wake - night.bed) : ""}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
