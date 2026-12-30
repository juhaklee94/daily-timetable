import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { dateToISO, todayISO } from "../../utils/time";

interface Props {
  value: string; // YYYY-MM-DD
  onPick: (date: string) => void;
  onClose: () => void;
}

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Small month-grid date picker (macOS style: "Dec 2026" + ◀ ● ▶, a
 * fixed 6-week grid with neighbouring months' days dimmed). Used by
 * CalendarEventEditor to change an event's start/end date by clicking
 * instead of typing. */
export function DatePickerPopover({ value, onPick, onClose }: Props) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [y, m] = value.split("-").map(Number);
  const [view, setView] = useState({ year: y, month: m - 1 });
  const [above, setAbove] = useState(false);

  // Drops below its date by default; flips above when that would run past
  // the nearest clipping ancestor (or the window), e.g. for events near
  // the bottom of the calendar.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let clipBottom = window.innerHeight;
    for (let p = el.parentElement; p; p = p.parentElement) {
      if (getComputedStyle(p).overflowY !== "visible") {
        clipBottom = Math.min(clipBottom, p.getBoundingClientRect().bottom);
        break;
      }
    }
    setAbove(el.getBoundingClientRect().bottom > clipBottom);
  }, []);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const step = (delta: number) => {
    const d = new Date(view.year, view.month + delta, 1);
    setView({ year: d.getFullYear(), month: d.getMonth() });
  };

  const today = todayISO();
  const first = new Date(view.year, view.month, 1);
  const cells = Array.from({ length: 42 }, (_, i) => new Date(view.year, view.month, 1 - first.getDay() + i));

  return (
    <div className={"date-picker" + (above ? " is-above" : "")} ref={ref}>
      <div className="date-picker__header">
        <span className="date-picker__title">
          {MONTHS[view.month]} {view.year}
        </span>
        <div className="date-picker__nav">
          <button type="button" aria-label="Previous month" onClick={() => step(-1)}>
            ◀
          </button>
          <button
            type="button"
            aria-label="Today"
            onClick={() => {
              const t = new Date();
              setView({ year: t.getFullYear(), month: t.getMonth() });
            }}
          >
            ●
          </button>
          <button type="button" aria-label="Next month" onClick={() => step(1)}>
            ▶
          </button>
        </div>
      </div>
      <div className="date-picker__grid">
        {WEEKDAYS.map((w) => (
          <div key={w} className="date-picker__weekday">
            {w}
          </div>
        ))}
        {cells.map((d) => {
          const iso = dateToISO(d);
          return (
            <button
              key={iso}
              type="button"
              className={
                "date-picker__day" +
                (d.getMonth() !== view.month ? " is-outside" : "") +
                (iso === today ? " is-today" : "") +
                (iso === value ? " is-selected" : "")
              }
              onClick={() => onPick(iso)}
            >
              {d.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}
