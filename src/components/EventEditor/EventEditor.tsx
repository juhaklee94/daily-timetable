import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { EventItem } from "../../types";
import { TextColorPicker } from "./TextColorPicker";
import { TagField } from "./TagField";
import "./EventEditor.css";

interface Props {
  event: EventItem;
  anchor: { x: number; y: number };
  /** Every change applies immediately. Returns false if the change was
   * rejected (overlap, too-short duration, outside the Time Box range) —
   * rejected changes are simply not applied, with no error message shown. */
  onChange: (event: EventItem) => boolean;
  onClose: () => void;
  /** The tags this day's events use — offered while the tag is empty. */
  dayTags: string[];
}

/** 30-minute-increment options for the start/end dropdowns —
 * "00:00".."23:30" (48 entries), matching the Time Box grid's own 30-min
 * slot resolution (unlike the day-range settings popup's whole-hour-only
 * picker, an event's start/end needs the finer granularity). */
const TIME_OPTIONS: string[] = Array.from({ length: 48 }, (_, i) => {
  const h = Math.floor(i / 2);
  const m = i % 2 === 0 ? "00" : "30";
  return `${String(h).padStart(2, "0")}:${m}`;
});

/** The popup's gap to the window's top and bottom edges. */
const EDGE = 8;

export function EventEditor({ event, anchor, onChange, onClose, dayTags }: Props) {
  const titleRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  // Where the popup sits, from its real height: under the click if it fits there, otherwise
  // above it (its bottom at the click) so the clicked part of the event
  // and what's below it stay in view — never past the window's top, and
  // scrolling only when it's taller than the whole window.
  const [fit, setFit] = useState<{ top: number; maxHeight?: number } | null>(null);
  useLayoutEffect(() => {
    const el = boxRef.current!;
    const full = el.scrollHeight + el.offsetHeight - el.clientHeight;
    const room = window.innerHeight - 2 * EDGE;
    const next = {
      top: Math.max(EDGE, anchor.y + full <= window.innerHeight - EDGE ? anchor.y : anchor.y - full),
      maxHeight: full > room ? room : undefined,
    };
    setFit((prev) => (prev && prev.top === next.top && prev.maxHeight === next.maxHeight ? prev : next));
  });

  useEffect(() => {
    titleRef.current?.focus();
    titleRef.current?.select();
  }, []);

  // Rejected changes (overlap, too-short duration, outside range) are
  // simply not applied — no error message is shown for them.
  const apply = (candidate: EventItem) => {
    onChange(candidate);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape" || e.key === "Enter") {
      e.stopPropagation();
      onClose();
    }
  };

  const style: React.CSSProperties = {
    left: Math.min(anchor.x, window.innerWidth - 300),
    top: fit ? fit.top : Math.min(anchor.y, window.innerHeight - 360),
    maxHeight: fit?.maxHeight,
    overflowY: fit?.maxHeight !== undefined ? "auto" : undefined,
  };

  return (
    <div ref={boxRef} className="event-editor" style={style} onKeyDown={handleKeyDown}>
      <div className="event-editor__title-row">
        <input
          ref={titleRef}
          className="event-editor__title"
          value={event.title}
          placeholder="일정명"
          style={event.textColor ? { color: event.textColor } : undefined}
          onChange={(e) => apply({ ...event, title: e.target.value })}
        />
        <TextColorPicker
          value={event.textColor}
          onChange={(textColor) => apply({ ...event, textColor })}
        />
        <button
          type="button"
          className={"event-editor__exclude-toggle" + (event.excluded ? " is-active" : "")}
          onClick={() => apply({ ...event, excluded: !event.excluded })}
          aria-pressed={!!event.excluded}
          aria-label="일정 제외"
          data-tip="일정 제외"
        >
          {/* A slashed circle; "일정 제외" shows on hover (data-tip). */}
          <svg className="event-editor__exclude-icon" viewBox="0 0 10 10" aria-hidden="true">
            <circle cx="5" cy="5" r="4" />
            <path d="M2.2 7.8 L7.8 2.2" />
          </svg>
        </button>
      </div>

      {/* The tag (always shown): empty = no tag. */}
      <TagField tag={event.tag} dayTags={dayTags} onChange={(tag) => apply({ ...event, tag })} />

      <div className="event-editor__time-row">
        <span className="event-editor__time-field-label">시간</span>
        <div className="event-editor__time-controls">
          <TimeSelect value={event.start} onChange={(v) => apply({ ...event, start: v })} />
          <span className="event-editor__time-sep">~</span>
          <TimeSelect value={event.end} onChange={(v) => apply({ ...event, end: v })} />
        </div>
      </div>
    </div>
  );
}

/** Rows the open time list shows: the chosen time with 2 above and 2
 * below; the rest is a scroll away. */
const LIST_ROWS = 5;
const LIST_ROW_PX = 26;

/** A <select> (keyboard and value as usual) whose click opens this short
 * list instead of the browser's full-height one. */
function TimeSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open || !listRef.current) return;
    listRef.current.scrollTop = (TIME_OPTIONS.indexOf(value) - (LIST_ROWS - 1) / 2) * LIST_ROW_PX;
  }, [open, value]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Closes only the list, not the editor.
      e.stopPropagation();
      setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  return (
    <span className="event-editor__time-pick" ref={rootRef}>
      <select
        className="event-editor__time-select"
        value={value}
        onMouseDown={(e) => {
          e.preventDefault();
          setOpen((o) => !o);
        }}
        onChange={(e) => onChange(e.target.value)}
      >
        {TIME_OPTIONS.map((hhmm) => (
          <option key={hhmm} value={hhmm}>
            {hhmm}
          </option>
        ))}
      </select>
      {open && (
        <div className="event-editor__time-list" ref={listRef} style={{ height: LIST_ROWS * LIST_ROW_PX }}>
          {TIME_OPTIONS.map((hhmm) => (
            <button
              type="button"
              key={hhmm}
              className={"event-editor__time-option" + (hhmm === value ? " is-active" : "")}
              style={{ height: LIST_ROW_PX }}
              onClick={() => {
                onChange(hhmm);
                setOpen(false);
              }}
            >
              {hhmm}
            </button>
          ))}
        </div>
      )}
    </span>
  );
}
