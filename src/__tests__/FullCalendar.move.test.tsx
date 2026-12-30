import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, fireEvent, screen, cleanup } from "@testing-library/react";
import App from "../App";

function dayBg(dayText: string): HTMLElement {
  const num = Array.from(document.querySelectorAll(".full-cal__day-bg:not(.is-outside) .full-cal__day-num")).find(
    (el) => el.textContent === dayText,
  )!;
  return num.closest(".full-cal__day-bg") as HTMLElement;
}

function storedEvent() {
  return JSON.parse(localStorage.getItem("dtb:dateEvents")!)[0];
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  render(<App />);
  fireEvent.click(screen.getAllByLabelText("달력 열기")[0]);
  // A one-day event on the 9th, editor closed.
  fireEvent.doubleClick(dayBg("9"));
  fireEvent.keyDown(document.querySelector(".cal-event-editor__title")!, { key: "Escape" });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function drag(bar: HTMLElement, toDay: string) {
  fireEvent.mouseDown(bar, { button: 0, clientX: 0, clientY: 0 });
  fireEvent.mouseMove(window, { clientX: 100, clientY: 100 });
  fireEvent.mouseEnter(dayBg(toDay));
  fireEvent.mouseUp(window);
}

describe("full calendar: drag a selected event to move it", () => {
  it("moves the selected event by the days dragged, keeping its length", () => {
    const bar = document.querySelector(".full-cal__event-bar") as HTMLElement;
    fireEvent.click(bar);
    const before = storedEvent();
    drag(bar, "12");
    const after = storedEvent();
    expect(after.startDate.slice(-2)).toBe("12");
    expect(after.endDate.slice(-2)).toBe("12");
    expect(before.startDate.slice(-2)).toBe("09");
  });

  it("moves an unselected event too, selecting it", () => {
    fireEvent.click(dayBg("20")); // deselect
    const bar = document.querySelector(".full-cal__event-bar") as HTMLElement;
    expect(bar.className).not.toContain("is-selected");
    drag(bar, "12");
    expect(storedEvent().startDate.slice(-2)).toBe("12");
    expect(document.querySelector(".full-cal__event-bar")!.className).toContain("is-selected");
  });
});
