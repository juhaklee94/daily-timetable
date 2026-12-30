import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { DateEvent } from "../../types";
import { PRESET_COLORS } from "../../types";
import { calendarColor } from "./calendarColors";
import { DatePickerPopover } from "./DatePickerPopover";

interface Props {
  event: DateEvent;
  /** The date whose bar segment this popover points at (see
   * FullCalendar's editorAnchorISO); null = the event's last segment. */
  anchorISO: string | null;
  onChange: (patch: Partial<DateEvent>) => void;
  onClose: () => void;
}

/** Ref per macOS Calendar's New Event popover, but only its 1st row
 * (title + color) and 3rd row (date range — double-click either date to
 * pick a new one from a month grid; this Calendar has no time concept
 * at all).
 * Location/video/invitees/notes/etc are deliberately not implemented
 * (see spec 7-2, 7-4). */
function formatDateLabel(iso: string): string {
  const d = new Date(iso);
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  return `${months[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

const GAP_PX = 10; // bar edge -> popover edge (the arrow sits in this gap)
const EDGE_PX = 8; // minimum distance from the calendar's own edges

export function CalendarEventEditor({ event, anchorISO, onChange, onClose }: Props) {
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number; arrowTop: number; side: "right" | "left" } | null>(
    null
  );
  const [picking, setPicking] = useState<"start" | "end" | null>(null);

  // macOS Calendar style: sits just to the right of the event's bar,
  // vertically centered on it, with an arrow pointing back at it —
  // flipped to the bar's left when there isn't room on the right.
  useLayoutEffect(() => {
    const pop = popoverRef.current;
    const container = pop?.offsetParent as HTMLElement | null;
    if (!pop || !container) return;
    const segments = [...container.querySelectorAll<HTMLElement>(".full-cal__event-bar")].filter(
      (el) => el.dataset.eventId === event.id
    );
    const bar =
      (anchorISO &&
        segments.find((el) => el.dataset.clipStart! <= anchorISO && anchorISO <= el.dataset.clipEnd!)) ||
      segments[segments.length - 1];
    if (!bar) return;
    const c = container.getBoundingClientRect();
    const b = bar.getBoundingClientRect();
    const w = pop.offsetWidth;
    const h = pop.offsetHeight;
    const barMid = b.top + b.height / 2 - c.top;
    let side: "right" | "left" = "right";
    let left = b.right - c.left + GAP_PX;
    if (left + w > c.width - EDGE_PX && b.left - c.left - GAP_PX - w >= EDGE_PX) {
      side = "left";
      left = b.left - c.left - GAP_PX - w;
    }
    const top = Math.max(EDGE_PX, Math.min(barMid - h / 2, c.height - h - EDGE_PX));
    const arrowTop = Math.max(12, Math.min(barMid - top, h - 12));
    setPos((prev) =>
      prev && prev.left === left && prev.top === top && prev.arrowTop === arrowTop && prev.side === side
        ? prev
        : { left, top, arrowTop, side }
    );
  });

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    // Deferred so the very click that opened this (dblclick) doesn't
    // immediately close it via the same event's bubble.
    const t = setTimeout(() => document.addEventListener("mousedown", onDocClick), 0);
    return () => {
      clearTimeout(t);
      document.removeEventListener("mousedown", onDocClick);
    };
  }, [onClose]);

  const isSingleDay = event.startDate === event.endDate;
  const closePicker = useCallback(() => setPicking(null), []);

  return (
    <div
      className={"cal-event-editor" + (pos ? ` is-anchored is-${pos.side}` : "")}
      ref={popoverRef}
      style={
        pos
          ? ({ left: pos.left, top: pos.top, "--arrow-top": `${pos.arrowTop}px` } as React.CSSProperties)
          : undefined
      }
    >
      <div className="cal-event-editor__row1">
        <input
          className="cal-event-editor__title"
          value={event.title}
          placeholder="New Event"
          autoFocus
          onChange={(e) => onChange({ title: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "Escape") onClose();
          }}
        />
        <div className="cal-event-editor__colors">
          {PRESET_COLORS.map((c) => (
            <button
              key={c.name}
              type="button"
              className={"cal-event-editor__swatch" + (event.color === c.value ? " is-active" : "")}
              style={{ background: calendarColor(c.value) }}
              aria-label={c.name}
              onClick={() => onChange({ color: c.value })}
            />
          ))}
        </div>
      </div>
      <div className="cal-event-editor__row3">
        <span
          className={"cal-event-editor__date-part" + (picking === "start" ? " is-picking" : "")}
          onDoubleClick={() => setPicking("start")}
        >
          {formatDateLabel(event.startDate)}
          {picking === "start" && (
            <DatePickerPopover
              value={event.startDate}
              onClose={closePicker}
              onPick={(d) => {
                // A single-day event moves as a whole; otherwise keep
                // startDate <= endDate by dragging the end along.
                onChange(isSingleDay || d > event.endDate ? { startDate: d, endDate: d } : { startDate: d });
                closePicker();
              }}
            />
          )}
        </span>
        {!isSingleDay && (
          <>
            {" – "}
            <span
              className={"cal-event-editor__date-part" + (picking === "end" ? " is-picking" : "")}
              onDoubleClick={() => setPicking("end")}
            >
              {formatDateLabel(event.endDate)}
              {picking === "end" && (
                <DatePickerPopover
                  value={event.endDate}
                  onClose={closePicker}
                  onPick={(d) => {
                    onChange(d < event.startDate ? { startDate: d, endDate: d } : { endDate: d });
                    closePicker();
                  }}
                />
              )}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
