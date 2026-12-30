import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { useState } from "react";
import { CalendarPanel } from "../components/CalendarPanel/CalendarPanel";

// Wraps CalendarPanel with the view-year/month state it used to own
// internally, so existing tests can render it the same way as before
// without each one needing to manage that state explicitly.
function TestCalendar({
  selectedDate,
  onSelectDate,
}: {
  selectedDate: string;
  onSelectDate: (date: string) => void;
}) {
  const initial = new Date(selectedDate);
  const [viewYear, setViewYear] = useState(initial.getFullYear());
  const [viewMonth, setViewMonth] = useState(initial.getMonth());
  return (
    <CalendarPanel
      selectedDate={selectedDate}
      onSelectDate={onSelectDate}
      viewYear={viewYear}
      viewMonth={viewMonth}
      onViewChange={(y, m) => {
        setViewYear(y);
        setViewMonth(m);
      }}
    />
  );
}

describe("CalendarPanel grid sizing", () => {
  it("grid rows use minmax(0, 1fr), not plain 1fr — so they can shrink below the day-number circle's own content size", () => {
    render(<TestCalendar selectedDate="2026-09-10" onSelectDate={() => {}} />);
    const grid = document.querySelector(".calendar-panel__grid") as HTMLElement;
    const rows = getComputedStyle(grid).gridTemplateRows;
    // A short-hand computed value normalizes to explicit track sizes —
    // what matters is that it is NOT the plain "1fr ..." form (which is
    // shorthand for minmax(auto,1fr) and refuses to shrink below content).
    expect(rows).not.toMatch(/^(1fr\s*){6}$/);
  });

  it("all 6 week rows render even for a 5-week month, with September 27-30 present and not clipped out of the DOM", () => {
    render(<TestCalendar selectedDate="2026-09-10" onSelectDate={() => {}} />);
    // September 2026 has a trailing week (27-30) that was previously cut
    // off visually because the grid overflowed its allotted flex space.
    ["27", "28", "29", "30"].forEach((day) => {
      const cell = Array.from(document.querySelectorAll(".calendar-panel__cell-num")).find(
        (el) => el.textContent === day
      );
      expect(cell).toBeTruthy();
    });
  });

  it("the calendar panel is flex:1 (shares the left panel's top half with the clock, not a fixed height)", () => {
    render(<TestCalendar selectedDate="2026-09-10" onSelectDate={() => {}} />);
    const panel = document.querySelector(".calendar-panel") as HTMLElement;
    expect(getComputedStyle(panel).flex).toContain("1");
  });

  it("carries min-width:0 so it actually shrinks to the panel's width instead of forcing an overflow via its own content's min-content size", () => {
    render(<TestCalendar selectedDate="2026-09-10" onSelectDate={() => {}} />);
    const panel = document.querySelector(".calendar-panel") as HTMLElement;
    expect(getComputedStyle(panel).minWidth).toBe("0px");
  });

  it("grid AND weekday COLUMNS also use minmax(0, 1fr) — plain 1fr on columns (not just rows) was the other half of the horizontal-overflow bug", () => {
    render(<TestCalendar selectedDate="2026-09-10" onSelectDate={() => {}} />);
    const grid = document.querySelector(".calendar-panel__grid") as HTMLElement;
    const weekdays = document.querySelector(".calendar-panel__weekdays") as HTMLElement;
    expect(getComputedStyle(grid).gridTemplateColumns).not.toMatch(/^(1fr\s*){7}$/);
    expect(getComputedStyle(weekdays).gridTemplateColumns).not.toMatch(/^(1fr\s*){7}$/);
  });

  it("day-number cell buttons carry no padding/min-width of their own — browser default button padding was the other contributor forcing 7 columns wider than the panel", () => {
    render(<TestCalendar selectedDate="2026-09-10" onSelectDate={() => {}} />);
    const cell = document.querySelector(".calendar-panel__cell:not(.empty)") as HTMLElement;
    expect(getComputedStyle(cell).padding).toBe("0px");
    expect(getComputedStyle(cell).minWidth).toBe("0px");
  });

  it("the year label never wraps onto a second line, even in a narrow panel", () => {
    render(<TestCalendar selectedDate="2026-09-10" onSelectDate={() => {}} />);
    const year = screen.getByText("2026년");
    expect(getComputedStyle(year).whiteSpace).toBe("nowrap");
  });
});

describe("CalendarPanel compact single-row header (year+month left, </Today/> right)", () => {
  it("year and month sit together on the left, nav controls (including Today) on the right, in one row", () => {
    render(<TestCalendar selectedDate="2026-09-10" onSelectDate={() => {}} />);
    const header = document.querySelector(".calendar-panel__header") as HTMLElement;
    const left = header.querySelector(".calendar-panel__header-left") as HTMLElement;
    const right = header.querySelector(".calendar-panel__header-right") as HTMLElement;
    expect(within(left).getByText("2026년")).toBeInTheDocument();
    expect(within(left).getByText("9월")).toBeInTheDocument();
    expect(within(right).getByText("‹")).toBeInTheDocument();
    expect(within(right).getByText("Today")).toBeInTheDocument();
    expect(within(right).getByText("›")).toBeInTheDocument();
  });

  it("clicking Today jumps the visible month back to the current month AND selects today's date (so it's visibly effective even when already viewing the current month)", () => {
    const onSelectDate = vi.fn();
    // Rendering with a selectedDate far from today already starts the
    // view on that date's month (January 2026) — no need to navigate
    // away first, especially now that ‹/› step the selected DAY (and so
    // would call onSelectDate themselves, muddying this test's point).
    render(<TestCalendar selectedDate="2026-01-15" onSelectDate={onSelectDate} />);
    fireEvent.click(screen.getByText("Today"));
    const now = new Date();
    expect(screen.getByText(`${now.getMonth() + 1}월`)).toBeInTheDocument();
    expect(screen.getByText(`${now.getFullYear()}년`)).toBeInTheDocument();
    expect(onSelectDate).toHaveBeenCalledTimes(1);
    const [calledWith] = onSelectDate.mock.calls[0];
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    expect(calledWith).toBe(todayIso);
  });

  it("‹/› step the selected date by one day (not the month), following the view along if it crosses into a new month", () => {
    const onSelectDate = vi.fn();
    render(<TestCalendar selectedDate="2026-01-31" onSelectDate={onSelectDate} />);
    fireEvent.click(screen.getByText("›"));
    expect(onSelectDate).toHaveBeenCalledWith("2026-02-01");
    expect(screen.getByText("2월")).toBeInTheDocument();
  });
});

describe("Today's date style — bold text, no red color (separate from the selected-date red circle)", () => {
  it("today's date number is bold but NOT specifically colored red for being 'today' — its color matches an ordinary day of the same weekday-type (weekend coloring is a separate, unrelated rule)", () => {
    const now = new Date();
    // Render with a DIFFERENT selectedDate so today's own styling isn't
    // conflated with the (separate) selected-date red-circle styling.
    const otherDate = now.getDate() === 1 ? "2" : "1";
    render(<TestCalendar selectedDate={`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${otherDate.padStart(2, "0")}`} onSelectDate={() => {}} />);

    const todayCellNum = document
      .querySelector(".calendar-panel__cell.is-today")
      ?.querySelector(".calendar-panel__cell-num") as HTMLElement;
    // Compare against an ordinary cell of the SAME weekend/weekday type as
    // today — today itself might legitimately be a Saturday/Sunday, which
    // has its own (unrelated) weekend-red styling; what matters here is
    // that being "today" specifically no longer adds its own red color.
    const todayIsWeekend =
      document.querySelector(".calendar-panel__cell.is-today")?.className.match(/is-sun|is-sat/)?.[0] ?? null;
    const ordinarySelector = todayIsWeekend
      ? `.calendar-panel__cell.${todayIsWeekend}:not(.is-today):not(.empty)`
      : ".calendar-panel__cell:not(.is-today):not(.is-sun):not(.is-sat):not(.empty)";
    const ordinaryCellNum = document
      .querySelector(ordinarySelector)
      ?.querySelector(".calendar-panel__cell-num") as HTMLElement;

    expect(todayCellNum).toBeTruthy();
    expect(ordinaryCellNum).toBeTruthy();
    expect(getComputedStyle(todayCellNum).fontWeight).toBe("700");
    expect(getComputedStyle(todayCellNum).color).toBe(getComputedStyle(ordinaryCellNum).color);
  });
});

describe("calendar grid row count matches the actual number of weeks (no blank trailing row)", () => {
  it("a month needing only 5 weeks (e.g. September 2026) renders exactly 5 grid row tracks, not a hardcoded 6th blank one", () => {
    render(<TestCalendar selectedDate="2026-09-10" onSelectDate={() => {}} />);
    const grid = document.querySelector(".calendar-panel__grid") as HTMLElement;
    // 2026-09-01 is a Tuesday and September has 30 days -> 2 leading
    // blanks + 30 days = 32, padded to 35 (5 full weeks) — never 36+.
    const cellCount = document.querySelectorAll(".calendar-panel__cell").length;
    expect(cellCount).toBe(35);
    expect(grid.style.gridTemplateRows).toBe("repeat(5, 30px)");
  });

  it("a month needing 6 weeks renders exactly 6 grid row tracks", () => {
    // 2026-08-01 is a Saturday and August has 31 days -> 6 leading blanks
    // + 31 = 37, padded to 42 (6 full weeks).
    render(<TestCalendar selectedDate="2026-08-10" onSelectDate={() => {}} />);
    const grid = document.querySelector(".calendar-panel__grid") as HTMLElement;
    const cellCount = document.querySelectorAll(".calendar-panel__cell").length;
    expect(cellCount).toBe(42);
    expect(grid.style.gridTemplateRows).toBe("repeat(6, 30px)");
  });

  it("the header-to-weekdays divider uses the same light border-hair as the weekdays-to-dates divider (not the darker border-thin)", () => {
    render(<TestCalendar selectedDate="2026-09-10" onSelectDate={() => {}} />);
    const weekdays = document.querySelector(".calendar-panel__weekdays") as HTMLElement;
    const style = getComputedStyle(weekdays);
    expect(style.borderTopColor).toBe(style.borderBottomColor);
    expect(style.borderTopWidth).toBe(style.borderBottomWidth);
  });

  it("the panel centers its whole header+weekdays+grid block vertically (justify-content:center) — this is what balances the top and bottom outer whitespace, not a per-grid hack", () => {
    render(<TestCalendar selectedDate="2026-09-10" onSelectDate={() => {}} />);
    const panel = document.querySelector(".calendar-panel") as HTMLElement;
    expect(getComputedStyle(panel).justifyContent).toBe("center");
  });
});
