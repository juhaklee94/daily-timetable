import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, fireEvent, screen } from "@testing-library/react";
import App from "../App";

// The date under the Timer view's clock (‹ Today ›), as shown in its title.
const titleDate = () => document.querySelector(".app-timer-mode .full-cal__title-date")!.textContent;

describe("Date title ‹ Today ›", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 8, 30, 12, 0));
  });
  afterEach(() => vi.useRealTimers());

  it("starts on today", () => {
    render(<App />);
    expect(titleDate()).toBe("2026 Sep 30 (Wed)");
  });

  it("‹ / › step the selected date by one day (across a month end too), and Today jumps back", () => {
    render(<App />);
    const timer = document.querySelector(".app-timer-mode") as HTMLElement;
    const inTimer = (label: string) => timer.querySelector(`[aria-label="${label}"]`) as HTMLElement;

    fireEvent.click(inTimer("다음날"));
    expect(titleDate()).toBe("2026 Oct 1 (Thu)");
    fireEvent.click(inTimer("전날"));
    fireEvent.click(inTimer("전날"));
    expect(titleDate()).toBe("2026 Sep 29 (Tue)");

    fireEvent.click(timer.querySelector(".full-cal__today-btn")!);
    expect(titleDate()).toBe("2026 Sep 30 (Wed)");
  });

  it("the date chosen in the Timer view is the one the calendar opens on", () => {
    render(<App />);
    fireEvent.click(document.querySelector('.app-timer-mode [aria-label="다음날"]')!);
    fireEvent.click(screen.getByLabelText("달력 열기"));
    expect(document.querySelector(".app-calendar-mode .full-cal__title-date")!.textContent).toBe("2026 Oct 1 (Thu)");
  });
});
