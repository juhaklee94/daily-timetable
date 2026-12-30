import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, fireEvent, screen } from "@testing-library/react";
import App from "../App";

function openFullCalendar() {
  // The calendar opens from the date title at the top of the Timer view.
  fireEvent.click(screen.getByLabelText("달력 열기"));
}

function fullCalDayBg(dayText: string): HTMLElement {
  const nums = Array.from(document.querySelectorAll(".full-cal__day-num"));
  const target = nums.find(
    (el) => el.textContent === dayText && !el.className.includes("is-outside")
  )!;
  return target.closest(".full-cal__day-bg") as HTMLElement;
}

function dragCreate(fromDay: string, toDay: string) {
  const from = fullCalDayBg(fromDay);
  const to = fullCalDayBg(toDay);
  fireEvent.mouseDown(from, { clientX: 0, clientY: 0 });
  // A real drag needs to move the pointer past the small "is this really
  // a drag, not just click wobble" arm threshold (see FullCalendar.tsx)
  // before it counts — jsdom has no real layout, so this is simulated
  // via an explicit mousemove far from the mousedown point, independent
  // of which cell it geometrically lands on (cell identity still comes
  // from the mouseDown/mouseEnter targets below).
  fireEvent.mouseMove(window, { clientX: 100, clientY: 100 });
  fireEvent.mouseEnter(to);
  fireEvent.mouseUp(window);
}

// Gives each date cell a fake, non-zero bounding rect keyed by its
// data-iso attribute, then restores the real getBoundingClientRect
// afterwards. Lets a test simulate a real pointer's (x, y) landing
// inside a specific cell's geometry — exercising FullCalendar's
// isoAtPoint hit-test — without needing an actual browser layout.
function withCellRects(
  rectsByIso: Record<string, { left: number; top: number; width: number; height: number }>,
  fn: () => void
) {
  const original = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const iso = this.dataset.iso;
    const r = iso ? rectsByIso[iso] : undefined;
    if (!r) return original.call(this);
    return {
      left: r.left,
      top: r.top,
      right: r.left + r.width,
      bottom: r.top + r.height,
      width: r.width,
      height: r.height,
      x: r.left,
      y: r.top,
      toJSON() {},
    } as DOMRect;
  };
  try {
    fn();
  } finally {
    Element.prototype.getBoundingClientRect = original;
  }
}

beforeEach(() => {
  localStorage.clear();
  // These tests' dates (2026-09-xx) are in the month they were written:
  // "today" stays there, so the calendar opens on that month.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 8, 30, 12, 0));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("MODE SWITCH", () => {
  it("A. initial state is Timer mode", () => {
    render(<App />);
    const timerMode = document.querySelector(".app-timer-mode") as HTMLElement;
    const calMode = document.querySelector(".app-calendar-mode") as HTMLElement;
    expect(getComputedStyle(timerMode).display).not.toBe("none");
    expect(getComputedStyle(calMode).display).toBe("none");
    expect(document.querySelector(".time-timer")).toBeTruthy();
  });

  it("B. clicking the mini calendar popup's expand sidebar switches to Full Calendar mode", () => {
    render(<App />);
    openFullCalendar();
    const timerMode = document.querySelector(".app-timer-mode") as HTMLElement;
    const calMode = document.querySelector(".app-calendar-mode") as HTMLElement;
    expect(getComputedStyle(calMode).display).not.toBe("none");
    expect(getComputedStyle(timerMode).display).toBe("none");
    expect(document.querySelector(".full-cal")).toBeTruthy();
  });

  it("C. clicking the close button while Full Calendar is open returns to Timer mode", () => {
    render(<App />);
    openFullCalendar();
    fireEvent.click(screen.getByLabelText("달력 닫기"));
    const timerMode = document.querySelector(".app-timer-mode") as HTMLElement;
    const calMode = document.querySelector(".app-calendar-mode") as HTMLElement;
    expect(getComputedStyle(timerMode).display).not.toBe("none");
    expect(getComputedStyle(calMode).display).toBe("none");
  });

  it("D. switching Calendar -> Timer preserves existing Timer DOM/state (never unmounted, just hidden)", () => {
    render(<App />);
    const timerBefore = document.querySelector(".time-timer");
    openFullCalendar();
    fireEvent.click(screen.getByLabelText("달력 닫기"));
    const timerAfter = document.querySelector(".time-timer");
    // Same DOM node identity — proof it was never unmounted/remounted.
    expect(timerAfter).toBe(timerBefore);
  });
});

describe("DATE EVENT", () => {
  it("E. double-clicking an empty date creates a DateEvent and opens the editor", () => {
    render(<App />);
    openFullCalendar();
    fireEvent.doubleClick(fullCalDayBg("9"));
    expect(document.querySelector(".full-cal__event-bar")).toBeTruthy();
    expect(document.querySelector(".cal-event-editor")).toBeTruthy();
  });

  it("F. single-clicking a DateEvent selects it without opening the editor", () => {
    render(<App />);
    openFullCalendar();
    fireEvent.doubleClick(fullCalDayBg("9"));
    fireEvent.keyDown(document.querySelector(".cal-event-editor__title")!, { key: "Escape" });
    const bar = document.querySelector(".full-cal__event-bar") as HTMLElement;
    fireEvent.click(bar);
    expect(bar.className).toContain("is-selected");
    expect(document.querySelector(".cal-event-editor")).toBeNull();
  });

  it("G. double-clicking an existing DateEvent opens its editor", () => {
    render(<App />);
    openFullCalendar();
    fireEvent.doubleClick(fullCalDayBg("9"));
    fireEvent.keyDown(document.querySelector(".cal-event-editor__title")!, { key: "Escape" });
    const bar = document.querySelector(".full-cal__event-bar") as HTMLElement;
    fireEvent.doubleClick(bar);
    expect(document.querySelector(".cal-event-editor")).toBeTruthy();
  });

  it("H. DateEvent has no time field anywhere in the editor", () => {
    render(<App />);
    openFullCalendar();
    fireEvent.doubleClick(fullCalDayBg("9"));
    const editorText = document.querySelector(".cal-event-editor")!.textContent!;
    expect(editorText).not.toMatch(/AM|PM|:\d\d/);
    expect(document.querySelectorAll('input[type="time"]').length).toBe(0);
  });

  it("I. changing the title updates the DateEvent immediately", () => {
    render(<App />);
    openFullCalendar();
    fireEvent.doubleClick(fullCalDayBg("9"));
    const titleInput = document.querySelector(".cal-event-editor__title") as HTMLInputElement;
    fireEvent.change(titleInput, { target: { value: "출장" } });
    expect(document.querySelector(".full-cal__event-bar")!.textContent).toBe("출장");
  });

  it("J. changing the color updates the DateEvent immediately", () => {
    render(<App />);
    openFullCalendar();
    fireEvent.doubleClick(fullCalDayBg("9"));
    const bar = () => document.querySelector(".full-cal__event-bar") as HTMLElement;
    const before = bar().style.getPropertyValue("--event-color");
    const swatches = document.querySelectorAll(".cal-event-editor__swatch");
    fireEvent.click(swatches[2]);
    // The bar's color comes from its --event-color (FullCalendar.css).
    expect(bar().style.getPropertyValue("--event-color")).not.toBe(before);
  });
});

describe("DRAG", () => {
  it("K. dragging 11 -> 14 creates exactly one DateEvent with startDate=11, endDate=14", () => {
    render(<App />);
    openFullCalendar();
    dragCreate("11", "14");
    const stored = JSON.parse(localStorage.getItem("dtb:dateEvents")!);
    expect(stored.length).toBe(1);
    expect(stored[0].startDate).toBe("2026-09-11");
    expect(stored[0].endDate).toBe("2026-09-14");
  });

  it("L. dragging 14 -> 11 (reverse direction) still gives startDate=11, endDate=14", () => {
    render(<App />);
    openFullCalendar();
    dragCreate("14", "11");
    const stored = JSON.parse(localStorage.getItem("dtb:dateEvents")!);
    expect(stored.length).toBe(1);
    expect(stored[0].startDate).toBe("2026-09-11");
    expect(stored[0].endDate).toBe("2026-09-14");
  });

  it("M. a multi-day drag never creates more than one DateEvent", () => {
    render(<App />);
    openFullCalendar();
    dragCreate("11", "14");
    const stored = JSON.parse(localStorage.getItem("dtb:dateEvents")!);
    expect(stored.length).toBe(1);
  });

  it("N. an event crossing a week boundary renders as 2 bar segments but stays 1 DateEvent", () => {
    render(<App />);
    openFullCalendar();
    // Sep 2026: Sep 11 is a Friday, Sep 14 is the following Monday —
    // this drag necessarily crosses a week row boundary.
    dragCreate("11", "14");
    const bars = document.querySelectorAll(".full-cal__event-bar");
    expect(bars.length).toBe(2); // two week-row segments
    const stored = JSON.parse(localStorage.getItem("dtb:dateEvents")!);
    expect(stored.length).toBe(1); // one underlying DateEvent
  });

  it("a plain click (mousedown+mouseup, no movement) does NOT create a DateEvent", () => {
    render(<App />);
    openFullCalendar();
    const cell = fullCalDayBg("15");
    fireEvent.mouseDown(cell);
    fireEvent.mouseUp(window);
    expect(document.querySelectorAll(".full-cal__event-bar").length).toBe(0);
  });

  it("a mousedown that wobbles into an adjacent date without a real drag does NOT create a DateEvent (regression: this used to fire on ordinary trackpad click jitter)", () => {
    render(<App />);
    openFullCalendar();
    const from = fullCalDayBg("8");
    const to = fullCalDayBg("15");
    fireEvent.mouseDown(from, { clientX: 100, clientY: 100 });
    // ~3.6px of movement — well under the arm threshold, like the tiny
    // wobble a trackpad click naturally has.
    fireEvent.mouseMove(window, { clientX: 102, clientY: 103 });
    fireEvent.mouseEnter(to);
    fireEvent.mouseUp(window);
    expect(document.querySelectorAll(".full-cal__event-bar").length).toBe(0);
    expect(localStorage.getItem("dtb:dateEvents")).toBeNull();
  });

  it("a drag that lands on the final cell WITHOUT that cell ever firing mouseenter still creates the event across the exact dragged range (regression: a fast real trackpad/mouse drag can skip a cell's mouseenter entirely, which used to leave the event spanning the wrong, stale range)", () => {
    render(<App />);
    openFullCalendar();
    const from = fullCalDayBg("8");
    withCellRects(
      {
        "2026-09-08": { left: 0, top: 0, width: 100, height: 50 },
        "2026-09-11": { left: 300, top: 0, width: 100, height: 50 },
      },
      () => {
        fireEvent.mouseDown(from, { clientX: 50, clientY: 25 });
        // The pointer jumps straight to a point inside day 11's cell —
        // simulating a fast drag that skipped every cell in between —
        // and NO mouseenter is ever fired for day 11 itself.
        fireEvent.mouseMove(window, { clientX: 350, clientY: 25 });
        fireEvent.mouseUp(window, { clientX: 350, clientY: 25 });
      }
    );
    const stored = JSON.parse(localStorage.getItem("dtb:dateEvents")!);
    expect(stored.length).toBe(1);
    expect(stored[0].startDate).toBe("2026-09-08");
    expect(stored[0].endDate).toBe("2026-09-11");
  });
});

describe("ABANDONED DRAFT", () => {
  // An untitled event is a valid event (shown as "New event"), never
  // silently deleted — see FullCalendar's closeAnyOpenEditor.
  it("starting a new drag while a just-created untitled event's editor is still open keeps that event and closes its editor", () => {
    render(<App />);
    openFullCalendar();
    // Create an untitled draft via double-click, same as test E, and
    // leave its editor open (never type a title, never close it).
    fireEvent.doubleClick(fullCalDayBg("9"));
    expect(document.querySelectorAll(".full-cal__event-bar").length).toBe(1);

    // Start a brand-new drag elsewhere without ever closing that editor.
    dragCreate("15", "16");

    const stored = JSON.parse(localStorage.getItem("dtb:dateEvents")!);
    expect(stored.map((e: { startDate: string; endDate: string }) => `${e.startDate}~${e.endDate}`)).toEqual([
      "2026-09-09~2026-09-09",
      "2026-09-15~2026-09-16",
    ]);
  });

  it("double-clicking a new empty date while a just-created untitled event's editor is still open keeps the previous event", () => {
    render(<App />);
    openFullCalendar();
    fireEvent.doubleClick(fullCalDayBg("9"));
    expect(document.querySelectorAll(".full-cal__event-bar").length).toBe(1);

    fireEvent.doubleClick(fullCalDayBg("20"));

    const stored = JSON.parse(localStorage.getItem("dtb:dateEvents")!);
    expect(stored.map((e: { startDate: string }) => e.startDate)).toEqual(["2026-09-09", "2026-09-20"]);
  });

  it("a draft that was given a title is NOT discarded when a new drag starts elsewhere", () => {
    render(<App />);
    openFullCalendar();
    fireEvent.doubleClick(fullCalDayBg("9"));
    const titleInput = document.querySelector(".cal-event-editor__title") as HTMLInputElement;
    fireEvent.change(titleInput, { target: { value: "출장" } });

    dragCreate("15", "16");

    const stored = JSON.parse(localStorage.getItem("dtb:dateEvents")!);
    expect(stored.length).toBe(2);
    expect(stored.some((e: { title: string }) => e.title === "출장")).toBe(true);
  });
});

describe("DELETE", () => {
  it("O. selected DateEvent + Delete removes it", () => {
    render(<App />);
    openFullCalendar();
    fireEvent.doubleClick(fullCalDayBg("9"));
    fireEvent.keyDown(document.querySelector(".cal-event-editor__title")!, { key: "Escape" });
    fireEvent.click(document.querySelector(".full-cal__event-bar")!);
    fireEvent.keyDown(window, { key: "Delete" });
    expect(document.querySelectorAll(".full-cal__event-bar").length).toBe(0);
  });

  it("P. selected DateEvent + Backspace removes it", () => {
    render(<App />);
    openFullCalendar();
    fireEvent.doubleClick(fullCalDayBg("9"));
    fireEvent.keyDown(document.querySelector(".cal-event-editor__title")!, { key: "Escape" });
    fireEvent.click(document.querySelector(".full-cal__event-bar")!);
    fireEvent.keyDown(window, { key: "Backspace" });
    expect(document.querySelectorAll(".full-cal__event-bar").length).toBe(0);
  });

  it("Q. Backspace while the title input has focus edits text instead of deleting the event", () => {
    render(<App />);
    openFullCalendar();
    fireEvent.doubleClick(fullCalDayBg("9"));
    const titleInput = document.querySelector(".cal-event-editor__title") as HTMLInputElement;
    fireEvent.change(titleInput, { target: { value: "회의" } });
    titleInput.focus();
    fireEvent.keyDown(titleInput, { key: "Backspace" });
    // The event must still exist — Backspace inside the input never
    // reaches the delete-selected-event handler.
    expect(document.querySelectorAll(".full-cal__event-bar").length).toBe(1);
  });
});

describe("STORAGE", () => {
  it("R. a created DateEvent survives a full remount (simulated reload)", () => {
    const { unmount } = render(<App />);
    openFullCalendar();
    fireEvent.doubleClick(fullCalDayBg("9"));
    const titleInput = document.querySelector(".cal-event-editor__title") as HTMLInputElement;
    fireEvent.change(titleInput, { target: { value: "저장확인" } });
    unmount();

    render(<App />);
    openFullCalendar();
    expect(document.querySelector(".full-cal__event-bar")!.textContent).toBe("저장확인");
  });

  it("S. DateEvents survive switching Calendar <-> Timer mode", () => {
    render(<App />);
    openFullCalendar();
    fireEvent.doubleClick(fullCalDayBg("9"));
    fireEvent.keyDown(document.querySelector(".cal-event-editor__title")!, { key: "Escape" });
    fireEvent.click(screen.getByLabelText("달력 닫기")); // -> timer
    openFullCalendar(); // -> calendar (reopens the popup, then +)
    expect(document.querySelectorAll(".full-cal__event-bar").length).toBe(1);
  });
});

describe("DATA ISOLATION", () => {
  it("T. creating a DateEvent does not create/modify any Time Box EventItem", () => {
    render(<App />);
    const dayBefore = localStorage.getItem("dtb:day:2026-09-11");
    openFullCalendar();
    fireEvent.doubleClick(fullCalDayBg("9"));
    const dayAfter = localStorage.getItem("dtb:day:2026-09-11");
    expect(dayAfter).toBe(dayBefore);
  });

  it("U. creating a Time Box EventItem does not create/modify any DateEvent", () => {
    render(<App />);
    const cell = document.querySelector('[data-slot-index="6"]') as HTMLElement;
    fireEvent.dblClick(cell);
    const editor = document.querySelector(".event-editor") as HTMLElement;
    if (editor) {
      const titleInput = editor.querySelector('input[placeholder="일정명"]') as HTMLInputElement;
      fireEvent.change(titleInput, { target: { value: "그림 연습" } });
    }
    expect(localStorage.getItem("dtb:dateEvents")).toBeNull();
  });
});

describe("DATE SYNC", () => {
  it("V. Full Calendar opens on the selected date's month", () => {
    render(<App />);
    openFullCalendar();
    expect(document.querySelector(".full-cal__title")!.textContent).toContain("Sep");
  });

  it("right-clicking a date shows no '타임박스 보기' menu", () => {
    render(<App />);
    openFullCalendar();
    fireEvent.contextMenu(fullCalDayBg("9"));
    expect(screen.queryByText("타임박스 보기")).toBeNull();
  });

  it("outlines the clicked date's cell (the selected date) in red", () => {
    render(<App />);
    openFullCalendar();
    fireEvent.click(fullCalDayBg("9"));
    expect(fullCalDayBg("9").className).toContain("is-selected-day");
  });
});

describe("Time Box while the calendar is open", () => {
  it("opening the calendar puts the Time Box away; closing it brings the Time Box back", () => {
    render(<App />);
    const grid = document.querySelector(".app-grid") as HTMLElement;
    const before = grid.style.gridTemplateColumns;
    openFullCalendar();
    expect(grid.style.gridTemplateColumns).toBe("minmax(0, 1fr) 6px");
    fireEvent.click(screen.getByLabelText("달력 닫기"));
    expect(grid.style.gridTemplateColumns).toBe(before);
    expect(document.querySelectorAll(".panel").length).toBe(2); // Panel B + C only
  });
});
