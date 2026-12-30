import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { CalendarDateTitle, CalendarDayNav } from "../components/FullCalendar/CalendarDateTitle";
import { shiftMonth } from "../utils/time";

describe("CalendarDateTitle", () => {
  it("shows the date as \"2026 Sep 30 (Wed)\" and clicking it toggles the calendar", () => {
    const onClick = vi.fn();
    render(<CalendarDateTitle date="2026-09-30" onClick={onClick} label="달력 열기" />);
    const title = screen.getByRole("button", { name: "달력 열기" });
    expect(title.querySelector(".full-cal__title-date")!.textContent).toBe("2026 Sep 30 (Wed)");
    fireEvent.click(title);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("CalendarDayNav", () => {
  it("‹ / › are previous / next day", () => {
    const onPrev = vi.fn();
    const onNext = vi.fn();
    render(<CalendarDayNav onPrev={onPrev} onToday={() => {}} onNext={onNext} />);
    fireEvent.click(screen.getByRole("button", { name: "전날" }));
    fireEvent.click(screen.getByRole("button", { name: "다음날" }));
    expect(onPrev).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});

describe("shiftMonth", () => {
  it("keeps the day, clamped to the target month's length, across years", () => {
    expect(shiftMonth("2026-09-29", 1)).toBe("2026-10-29");
    expect(shiftMonth("2026-08-31", 1)).toBe("2026-09-30");
    expect(shiftMonth("2026-01-15", -1)).toBe("2025-12-15");
    expect(shiftMonth("2026-12-31", 2)).toBe("2027-02-28");
  });
});
