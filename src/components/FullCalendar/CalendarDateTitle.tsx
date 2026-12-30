import { isoToDate } from "../../utils/time";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "2026 Sep 30 (Wed)" — the Full Calendar header's title, also shown at the
 * same spot in Timer mode (see App.tsx). Clicking it opens/closes the
 * calendar. */
export function CalendarDateTitle({ date, onClick, label }: { date: string; onClick: () => void; label: string }) {
  const d = isoToDate(date);
  return (
    <button type="button" className="full-cal__title" onClick={onClick} aria-label={label} title={label}>
      {/* Always as wide as the widest two-digit-day date ("2026 May 00" for
       * every month name, stacked invisibly underneath), with the real date
       * centered on top — so the box, and the ‹ Today › centered under it,
       * never move as the date changes. */}
      <span className="full-cal__title-fit">
        {MONTHS.map((m) => (
          <span key={m} className="full-cal__title-ghost" aria-hidden="true">
            {d.getFullYear()} {m} 00 (Wed)
          </span>
        ))}
        <span className="full-cal__title-date">
          {d.getFullYear()} {MONTHS[d.getMonth()]} <span className="full-cal__title-day">{d.getDate()}</span>{" "}
          <span className="full-cal__title-weekday">({WEEKDAYS[d.getDay()]})</span>
        </span>
      </span>
    </button>
  );
}

/** ‹ Today › — previous day / today / next day, right after the title in
 * both the Full Calendar header and Timer mode's copy of it. */
export function CalendarDayNav({ onPrev, onToday, onNext }: { onPrev: () => void; onToday: () => void; onNext: () => void }) {
  return (
    <div className="full-cal__nav">
      {/* Each arrow is an SVG that fills its whole button. */}
      <button type="button" className="full-cal__nav-arrow" onClick={onPrev} aria-label="전날">
        <svg viewBox="0 0 6 10" aria-hidden="true">
          <path d="M4.8 0.8 L1.2 5 L4.8 9.2" />
        </svg>
      </button>
      <button type="button" className="full-cal__today-btn" onClick={onToday} title="오늘">
        Today
      </button>
      <button type="button" className="full-cal__nav-arrow" onClick={onNext} aria-label="다음날">
        <svg viewBox="0 0 6 10" aria-hidden="true">
          <path d="M1.2 0.8 L4.8 5 L1.2 9.2" />
        </svg>
      </button>
    </div>
  );
}
