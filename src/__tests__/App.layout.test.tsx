import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import App from "../App";

describe("Layout", () => {
  it("the panel A left column (clock, mini calendar, BIG3/Small Things) no longer exists", () => {
    render(<App />);
    expect(document.querySelector(".panel--a")).toBeNull();
    expect(document.querySelector(".clock-box")).toBeNull();
    expect(document.querySelector(".memo-panel__section")).toBeNull();
    // The grid is now just Panel B (timer/calendar) + Panel C (Time Box).
    expect(document.querySelectorAll(".panel").length).toBe(2);
  });
});

describe("Time Box settings popup — button-style (dropdown) 시작/종료, no sliders, applies immediately", () => {
  function openTimeBoxSettings() {
    fireEvent.click(screen.getByText("⚙"));
  }
  function settingsPop() {
    return document.querySelector(".timetable__settings-pop") as HTMLElement | null;
  }

  it("shows 시작/종료 as <select> dropdowns (not free-text inputs), with no color sliders and no Cancel/Save buttons", () => {
    render(<App />);
    openTimeBoxSettings();
    const pop = settingsPop()!;
    expect(pop).toBeTruthy();
    // No more color-intensity sliders at all.
    expect(within(pop).queryAllByRole("slider").length).toBe(0);
    // No more Cancel/Save buttons — only the 숫자 on/off toggle remains.
    expect(within(pop).queryByText("저장")).toBeNull();
    expect(within(pop).queryByText("취소")).toBeNull();
    // 시작/종료 are real <select> elements now, defaulting to the
    // current settings (06:00 / 00:00).
    const selects = within(pop).getAllByRole("combobox") as HTMLSelectElement[];
    expect(selects.length).toBe(2);
    expect(selects[0].value).toBe("06:00");
    expect(selects[1].value).toBe("00:00");
    // Whole-hour options only, "00:00".."23:00".
    expect(within(selects[0]).getAllByRole("option").length).toBe(24);
  });

  it("changing 종료 applies immediately — no Save click needed — and is reflected in the Time Box grid range", () => {
    render(<App />);
    // Default range 06:00-00:00 = 18 hours = 18 rows.
    const rowsBefore = document.querySelectorAll(".timetable__row").length;
    expect(rowsBefore).toBe(18);

    openTimeBoxSettings();
    const pop = settingsPop()!;
    const [, endSelect] = within(pop).getAllByRole("combobox") as HTMLSelectElement[];
    fireEvent.change(endSelect, { target: { value: "23:00" } });

    // Re-query — the popup itself isn't remounted, so its own value updates.
    expect((within(settingsPop()!).getAllByRole("combobox")[1] as HTMLSelectElement).value).toBe(
      "23:00"
    );
    // 06:00-23:00 = 17 hours = 17 rows — applied without any Save click.
    expect(document.querySelectorAll(".timetable__row").length).toBe(17);
  });

  it("clicking anywhere outside the settings popup closes it", () => {
    render(<App />);
    openTimeBoxSettings();
    expect(settingsPop()).toBeTruthy();
    fireEvent.mouseDown(document.querySelector(".timetable__grid")!);
    expect(settingsPop()).toBeNull();
  });

  it("clicking inside the settings popup does not close it", () => {
    render(<App />);
    openTimeBoxSettings();
    const pop = settingsPop()!;
    fireEvent.mouseDown(pop);
    expect(settingsPop()).toBeTruthy();
  });
});

describe("Dismissing an open editor by clicking elsewhere", () => {
  it("clicking any other empty area also closes an open editor (e.g. the timer panel's own background)", () => {
    render(<App />);
    const cell = document.querySelector('[data-slot-index="6"]') as HTMLElement;
    fireEvent.dblClick(cell);
    expect(document.querySelector(".event-editor")).toBeTruthy();
    const panelB = document.querySelector(".panel--b") as HTMLElement;
    fireEvent.mouseDown(panelB);
    expect(document.querySelector(".event-editor")).toBeNull();
  });
});

describe("Time Box (panel C) is resizable, holds at its narrowest width, then is put away", () => {
  function resizeHandle() {
    return document.querySelector(".app-resize-handle") as HTMLElement;
  }
  function columns() {
    return (document.querySelector(".app-grid") as HTMLElement).style.gridTemplateColumns;
  }
  function timeBoxShown() {
    return (document.querySelector(".panel--c") as HTMLElement).style.display !== "none";
  }
  // Positive deltaX drags the handle right (a narrower Time Box). Each
  // call is its own drag, continuing from the width the last one left.
  function dragResizeBy(deltaX: number) {
    fireEvent.mouseDown(resizeHandle(), { clientX: 0 });
    fireEvent.mouseMove(document, { clientX: deltaX });
    fireEvent.mouseUp(document);
  }

  it("shows the full Time Box header (⚙, 원타이머, 되돌리기) at the default width", () => {
    render(<App />);
    expect(screen.getByText("원타이머")).toBeInTheDocument();
    expect(screen.getByLabelText("되돌리기")).toBeInTheDocument();
    expect(columns()).toBe("minmax(0, 1fr) 6px 340px");
  });

  it("dragging the handle right shrinks the Time Box and the B column (1fr) takes the room", () => {
    render(<App />);
    dragResizeBy(80);
    expect(columns()).toBe("minmax(0, 1fr) 6px 260px");
    expect(timeBoxShown()).toBe(true);
  });

  it("holds at 158px while the drag goes on past it", () => {
    render(<App />);
    dragResizeBy(220); // raw 120px
    expect(columns()).toBe("minmax(0, 1fr) 6px 158px");
    expect(timeBoxShown()).toBe(true);
  });

  it("is put away once the drag reaches 110px, and a click on the handle brings it back", () => {
    render(<App />);
    dragResizeBy(240); // raw 100px
    expect(columns()).toBe("minmax(0, 1fr) 6px");
    expect(timeBoxShown()).toBe(false);

    fireEvent.mouseDown(resizeHandle(), { clientX: 0 });
    fireEvent.mouseUp(document);
    expect(timeBoxShown()).toBe(true);
    expect(columns()).toBe("minmax(0, 1fr) 6px 340px");
  });

  it("never grows past the 340px ceiling", () => {
    render(<App />);
    dragResizeBy(-500);
    expect(columns()).toBe("minmax(0, 1fr) 6px 340px");
  });
});
