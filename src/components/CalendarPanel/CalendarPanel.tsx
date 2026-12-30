import { useState } from "react";
import { dateToISO, todayISO } from "../../utils/time";
import "./CalendarPanel.css";

interface Props {
  selectedDate: string; // YYYY-MM-DD
  onSelectDate: (date: string) => void;
  viewYear: number;
  viewMonth: number; // 0-indexed
  onViewChange: (year: number, month: number) => void;
  /** Shows the "+" button under the grid, to open Full Calendar mode in
   * Panel B. Omit to hide the button entirely (keeps this component
   * reusable elsewhere without the Full Calendar feature attached). */
  onOpenFullCalendar?: () => void;
  /** Double-clicking a date cell opens Full Calendar mode navigated to
   * that date (replaces the old right-edge "expand" sidebar strip,
   * which sat outside this component in App.tsx). Separate from
   * onOpenFullCalendar/the "+" button above so a caller can offer the
   * double-click shortcut without also showing that button. */
  onOpenFullCalendarAt?: (date: string) => void;
  /** Fired on ANY click within this panel — used by App.tsx to return
   * Panel B to Timer mode when Full Calendar is open, per spec: clicking
   * the mini calendar itself (not just a specific button) exits Full
   * Calendar mode, on top of that click's own normal effect (selecting a
   * date, navigating months, etc). No-op / omitted when not relevant. */
  onPanelClick?: () => void;
}

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

export function CalendarPanel({
  selectedDate,
  onSelectDate,
  viewYear,
  viewMonth,
  onViewChange,
  onOpenFullCalendar,
  onOpenFullCalendarAt,
  onPanelClick,
}: Props) {
  const [yearPickerOpen, setYearPickerOpen] = useState(false);
  const [yearInput, setYearInput] = useState(String(viewYear));

  const today = todayISO();

  const confirmYear = () => {
    const parsed = parseInt(yearInput, 10);
    if (!Number.isNaN(parsed) && parsed > 0) {
      onViewChange(parsed, viewMonth);
    }
    setYearPickerOpen(false);
  };

  const goToday = () => {
    const t = new Date();
    onViewChange(t.getFullYear(), t.getMonth());
    onSelectDate(todayISO());
  };

  // The ‹/› buttons step the SELECTED date by one day (not the visible
  // month) — the visible month follows along automatically once the new
  // day lands in a different month.
  const changeDay = (delta: number) => {
    const base = selectedDate ? new Date(selectedDate) : new Date();
    base.setDate(base.getDate() + delta);
    onSelectDate(dateToISO(base));
    onViewChange(base.getFullYear(), base.getMonth());
  };

  const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
  const totalDays = daysInMonth(viewYear, viewMonth);
  const cells: (number | null)[] = [
    ...Array(firstWeekday).fill(null),
    ...Array.from({ length: totalDays }, (_, i) => i + 1),
  ];
  // Pad to full weeks so the grid height is stable.
  while (cells.length % 7 !== 0) cells.push(null);

  return (
    <div className="calendar-panel" onClick={onPanelClick}>
      <div className="calendar-panel__header">
        <div className="calendar-panel__header-left">
          <div className="calendar-panel__year-wrap">
            <button
              className="calendar-panel__year"
              onClick={() => {
                setYearInput(String(viewYear));
                setYearPickerOpen((v) => !v);
              }}
            >
              {viewYear}년
            </button>
            {yearPickerOpen && (
              <div className="calendar-panel__year-popover">
                <input
                  type="number"
                  value={yearInput}
                  autoFocus
                  onChange={(e) => setYearInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") confirmYear();
                    if (e.key === "Escape") setYearPickerOpen(false);
                  }}
                  onBlur={confirmYear}
                />
              </div>
            )}
          </div>
          <span className="calendar-panel__month">{viewMonth + 1}월</span>
        </div>

        <div className="calendar-panel__header-right">
          <button
            className="calendar-panel__nav-arrow"
            onClick={() => changeDay(-1)}
            aria-label="전날"
          >
            ‹
          </button>
          <button className="calendar-panel__today-btn" onClick={goToday}>
            Today
          </button>
          <button
            className="calendar-panel__nav-arrow"
            onClick={() => changeDay(1)}
            aria-label="다음날"
          >
            ›
          </button>
        </div>
      </div>

      <div className="calendar-panel__weekdays">
        {WEEKDAYS.map((w, i) => (
          <div
            key={w}
            className={
              "calendar-panel__weekday" +
              (i === 0 || i === 6 ? " is-weekend" : "")
            }
          >
            {w}
          </div>
        ))}
      </div>

      <div className="calendar-panel__grid-wrap">
        <div
          className="calendar-panel__grid"
          style={{ gridTemplateRows: `repeat(${cells.length / 7}, 30px)` }}
        >
          {cells.map((day, idx) => {
            if (day === null) return <div key={idx} className="calendar-panel__cell empty" />;
            const iso = dateToISO(new Date(viewYear, viewMonth, day));
            const isToday = iso === today;
            const isSelected = iso === selectedDate;
            const weekdayIdx = (firstWeekday + day - 1) % 7;
            return (
              <button
                key={idx}
                className={
                  "calendar-panel__cell" +
                  (weekdayIdx === 0 ? " is-sun" : "") +
                  (weekdayIdx === 6 ? " is-sat" : "") +
                  (isToday ? " is-today" : "") +
                  (isSelected ? " is-selected" : "")
                }
                onClick={() => onSelectDate(iso)}
                onDoubleClick={() => {
                  onSelectDate(iso);
                  onOpenFullCalendarAt?.(iso);
                }}
              >
                <span className="calendar-panel__cell-num">{day}</span>
              </button>
            );
          })}
        </div>
      </div>

      {onOpenFullCalendar && (
        <button
          type="button"
          className="calendar-panel__open-full"
          onClick={(e) => {
            // Stop this from also bubbling to onPanelClick above — that
            // handler is for returning FROM Full Calendar mode, and this
            // button's whole purpose is the opposite (opening it).
            e.stopPropagation();
            onOpenFullCalendar();
          }}
          aria-label="전체 달력 열기"
          title="전체 달력 열기"
        >
          +
        </button>
      )}
    </div>
  );
}
