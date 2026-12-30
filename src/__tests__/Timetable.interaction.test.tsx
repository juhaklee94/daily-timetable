import { useState } from "react";
import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { Timetable } from "../components/Timetable/Timetable";
import type { DayData, EventItem, TimetableSettings } from "../types";

const settings: TimetableSettings = { startTime: "07:00", endTime: "02:00" };

function emptyDay(events: EventItem[] = []): DayData {
  return {
    date: "2026-08-14",
    big3: ["", "", ""],
    smallThings: [],
    timetableSettings: null,
    events,
  };
}

function Harness({
  initialDay,
  now = new Date(2026, 7, 14, 11, 45),
  timetableSettings = settings,
}: {
  initialDay: DayData;
  now?: Date;
  timetableSettings?: TimetableSettings;
}) {
  const [day, setDay] = useState(initialDay);
  return (
    <div>
      <div data-testid="event-times">
        {day.events
          .map(
            (e) =>
              `${e.id}:${e.start}-${e.end}:${e.color}:rest${e.restMinutes ?? 0}:big${e.isBig ? 1 : 0}`
          )
          .join("|")}
      </div>
      <Timetable
        day={day}
        settings={timetableSettings}
        onSettingsChange={() => {}}
        onApplySettingsToAll={() => {}}
        eventColorIntensity={50}
        showDialNumbers={true}
        onToggleDialNumbers={() => {}}
        use24Hour={true}
        onToggle24Hour={() => {}}
        onDayChange={(updater) => setDay(updater)}
        now={now}
        isToday
        isPast={false}
        compact={false}
      />
    </div>
  );
}

function cell(index: number): HTMLElement {
  return document.querySelector(`[data-slot-index="${index}"]`) as HTMLElement;
}

function editorEl(): HTMLElement {
  return document.querySelector(".event-editor") as HTMLElement;
}

describe("C. Timetable (30-min cell grid) — drag-select to create", () => {
  it("selects a growing/shrinking range of cells while dragging, before release", () => {
    render(<Harness initialDay={emptyDay()} />);
    fireEvent.pointerDown(cell(5));
    fireEvent.pointerEnter(cell(8));
    // TEST E (part 1): start slot 5 -> current slot 8 => 4 slots selected
    let preview = document.querySelectorAll(".timetable__cell.is-preview");
    expect(preview.length).toBe(4);

    // TEST E (part 2): moving back to slot 6 => 2 slots selected
    fireEvent.pointerEnter(cell(6));
    preview = document.querySelectorAll(".timetable__cell.is-preview");
    expect(preview.length).toBe(2);

    fireEvent.pointerUp(window);
    // A real drag opens the editor with a not-yet-saved draft — nothing is
    // added to day.events until Confirm.
    const times = screen.getByTestId("event-times").textContent!;
    expect(times).toBe("");
    expect(editorEl()).toBeTruthy();
  });

  it("rejects a drag-created selection that overlaps an existing event", () => {
    const existing: EventItem = {
      id: "e1",
      title: "기존",
      start: "10:00",
      end: "11:00",
      color: "#5B9BD5",
      evaluation: null,
    };
    render(<Harness initialDay={emptyDay([existing])} />);
    // existing occupies slots 6,7 (10:00-11:00). Start the drag on the empty
    // slot 8 (11:00-11:30) and extend it backward into slot 6, which overlaps.
    fireEvent.pointerDown(cell(8));
    fireEvent.pointerEnter(cell(6));
    fireEvent.pointerUp(window);
    // Overlap is silently rejected — no error message is shown for it.
    expect(document.querySelector(".timetable__warning")).toBeNull();
    const times = screen.getByTestId("event-times").textContent!;
    expect(times.split("|").length).toBe(1); // unchanged
    expect(editorEl()).toBeFalsy();
  });

  it("a right-click on an empty cell never starts a drag (its release is lost to the context menu)", () => {
    render(<Harness initialDay={emptyDay()} />);
    fireEvent.pointerDown(cell(5), { button: 2 });
    fireEvent.pointerEnter(cell(6));
    expect(document.querySelectorAll(".timetable__cell.is-preview").length).toBe(0);
  });

  it("a drag whose release was never seen ends on the next buttonless move, without committing", () => {
    render(<Harness initialDay={emptyDay()} />);
    fireEvent.pointerDown(cell(5));
    fireEvent.pointerMove(window, { buttons: 0 });
    fireEvent.pointerEnter(cell(6));
    expect(document.querySelectorAll(".timetable__cell.is-preview").length).toBe(0);
    fireEvent.pointerUp(window);
    expect(editorEl()).toBeFalsy();
  });
});

describe("C. Timetable — move & resize by whole 30-min cells", () => {
  function dayWith3SlotEvent(): DayData {
    // 10:00~11:30 -> slots 6,7,8 (TEST B)
    return emptyDay([
      { id: "e1", title: "일정", start: "10:00", end: "11:30", color: "#5B9BD5", evaluation: null },
    ]);
  }

  it("TEST F: moving a 3-slot event by one cell shifts both start and end by 30 minutes", () => {
    render(<Harness initialDay={dayWith3SlotEvent()} />);
    // Grab the strictly-middle cell (7) to move the whole event, not resize it.
    fireEvent.pointerDown(cell(7));
    fireEvent.pointerEnter(cell(8));
    fireEvent.pointerUp(window);
    const times = screen.getByTestId("event-times").textContent!;
    expect(times).toContain("e1:10:30-12:00:");
  });

  it("dragging the FIRST cell of an event now moves it (never resizes start)", () => {
    render(<Harness initialDay={dayWith3SlotEvent()} />);
    fireEvent.pointerDown(cell(6)); // first filled cell (10:00-10:30)
    fireEvent.pointerEnter(cell(5)); // drag back by one cell
    fireEvent.pointerUp(window);
    // Whole event shifts by one slot (30min) instead of only the start
    // changing — duration (1h30m) is preserved.
    const times = screen.getByTestId("event-times").textContent!;
    expect(times).toContain("e1:09:30-11:00:");
  });

  it("dragging the LAST cell of an event also moves it (never resizes end)", () => {
    render(<Harness initialDay={dayWith3SlotEvent()} />);
    fireEvent.pointerDown(cell(8)); // last filled cell (11:00-11:30)
    fireEvent.pointerEnter(cell(9)); // drag forward by one cell
    fireEvent.pointerUp(window);
    const times = screen.getByTestId("event-times").textContent!;
    expect(times).toContain("e1:10:30-12:00:");
  });

  it("resize handle: dragging the bottom-right corner handle extends the end by whole cells", () => {
    render(<Harness initialDay={dayWith3SlotEvent()} />);
    const handle = screen.getByTestId("resize-handle-e1");
    fireEvent.pointerDown(handle, { clientY: 0 });
    fireEvent.pointerEnter(cell(9)); // extend end by one cell
    fireEvent.pointerUp(window);
    const times = screen.getByTestId("event-times").textContent!;
    expect(times).toContain("e1:10:00-12:00:");
  });

  it("resize handle: dragging backward shrinks the end by whole cells", () => {
    render(<Harness initialDay={dayWith3SlotEvent()} />);
    const handle = screen.getByTestId("resize-handle-e1");
    fireEvent.pointerDown(handle, { clientY: 0 });
    fireEvent.pointerEnter(cell(7)); // shrink end backward by one cell
    fireEvent.pointerUp(window);
    const times = screen.getByTestId("event-times").textContent!;
    expect(times).toContain("e1:10:00-11:00:");
  });

  it("start resize handle: dragging the (invisible) left-edge handle on the first cell adjusts the start", () => {
    render(<Harness initialDay={dayWith3SlotEvent()} />);
    const handle = screen.getByTestId("resize-handle-start-e1");
    fireEvent.pointerDown(handle, { clientY: 0 });
    fireEvent.pointerEnter(cell(5)); // extend start earlier by one cell
    fireEvent.pointerUp(window);
    const times = screen.getByTestId("event-times").textContent!;
    expect(times).toContain("e1:09:30-11:30:");
  });

  it("the resize preview updates live while dragging, before the pointer is released", () => {
    render(<Harness initialDay={dayWith3SlotEvent()} />);
    const handle = screen.getByTestId("resize-handle-e1");
    fireEvent.pointerDown(handle, { clientY: 0 });
    fireEvent.pointerEnter(cell(9)); // still mid-drag, not released yet
    // The prospective new cell shows a live preview immediately, without
    // waiting for pointerUp.
    expect(cell(9).className).toContain("is-preview");
    fireEvent.pointerUp(window);
  });

  it("rejects a move that would overlap another event", () => {
    const day = emptyDay([
      { id: "e1", title: "A", start: "10:00", end: "11:30", color: "#5B9BD5", evaluation: null },
      { id: "e2", title: "B", start: "12:00", end: "13:00", color: "#6FCF97", evaluation: null },
    ]);
    render(<Harness initialDay={day} />);
    fireEvent.pointerDown(cell(7)); // middle of A
    fireEvent.pointerEnter(cell(11)); // drag far enough to reach B's slots
    fireEvent.pointerUp(window);
    // Overlap is silently rejected — no error message is shown for it.
    expect(document.querySelector(".timetable__warning")).toBeNull();
    const times = screen.getByTestId("event-times").textContent!;
    expect(times).toContain("e1:10:00-11:30:"); // unchanged
  });

  it("TEST V: growing an event's end into the next one pushes every later event forward, shrinking the day's last event instead of overflowing", () => {
    const day = emptyDay([
      { id: "e1", title: "운동", start: "10:00", end: "11:00", color: "#5B9BD5", evaluation: null },
      { id: "e2", title: "씻기", start: "11:00", end: "12:00", color: "#6FCF97", evaluation: null },
      // Runs all the way to the configured day-end (02:00, per the shared
      // `settings` above) — the one event a push can't shift past.
      { id: "e3", title: "헴", start: "12:00", end: "02:00", color: "#EFE4B0", evaluation: null },
    ]);
    render(<Harness initialDay={day} />);
    const handle = screen.getByTestId("resize-handle-e1");
    fireEvent.pointerDown(handle, { clientY: 0 });
    fireEvent.pointerEnter(cell(8)); // grow e1's end 11:00 -> 11:30, into e2's first slot
    fireEvent.pointerUp(window);

    const times = screen.getByTestId("event-times").textContent!;
    expect(times).toContain("e1:10:00-11:30:"); // grown by 30 min, as dragged
    expect(times).toContain("e2:11:30-12:30:"); // pushed 30 min later, same duration
    // e3 is pushed 30 min later too, but its END is capped at the day's
    // own end (02:00) rather than spilling past it — so it's shortened
    // by exactly the pushed amount instead of moving wholesale.
    expect(times).toContain("e3:12:30-02:00:");
  });

  it("TEST V2: the push is rejected outright when there's no room left to absorb it (last event already at the minimum)", () => {
    const tightSettings: TimetableSettings = { startTime: "07:00", endTime: "11:30" };
    const day = emptyDay([
      { id: "e1", title: "A", start: "10:00", end: "11:00", color: "#5B9BD5", evaluation: null },
      // The only later event, already exactly 30 min (the minimum) and
      // ending right at the day's own end — there's nowhere for a push
      // to go without crushing it below the minimum.
      { id: "e2", title: "B", start: "11:00", end: "11:30", color: "#6FCF97", evaluation: null },
    ]);
    render(<Harness initialDay={day} timetableSettings={tightSettings} />);
    const handle = screen.getByTestId("resize-handle-e1");
    fireEvent.pointerDown(handle, { clientY: 0 });
    fireEvent.pointerEnter(cell(8)); // try to grow e1's end 11:00 -> 11:30, into e2
    fireEvent.pointerUp(window);

    // Nothing changes — rejected the same way an unresolvable overlap
    // always was.
    const times = screen.getByTestId("event-times").textContent!;
    expect(times).toContain("e1:10:00-11:00:");
    expect(times).toContain("e2:11:00-11:30:");
  });
});

describe("A/B. single click = select, double click = edit", () => {
  function dayWithEvent(): DayData {
    return emptyDay([
      { id: "e1", title: "일정", start: "10:00", end: "11:00", color: "#5B9BD5", evaluation: null },
    ]);
  }

  it("TEST A: single click on an event selects it without opening the editor", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    fireEvent.click(cell(6));
    expect(editorEl()).toBeFalsy();
    expect(cell(6).className).toContain("is-selected");
  });

  it("TEST B: double click on an event opens the editor", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    fireEvent.dblClick(cell(6));
    expect(editorEl()).toBeTruthy();
  });

  it("clicking another event moves the selection", () => {
    const day = emptyDay([
      { id: "e1", title: "A", start: "10:00", end: "10:30", color: "#5B9BD5", evaluation: null },
      { id: "e2", title: "B", start: "12:00", end: "12:30", color: "#6FCF97", evaluation: null },
    ]);
    render(<Harness initialDay={day} />);
    fireEvent.click(cell(6));
    expect(cell(6).className).toContain("is-selected");
    fireEvent.click(cell(10));
    expect(cell(6).className).not.toContain("is-selected");
    expect(cell(10).className).toContain("is-selected");
  });

  it("dragging one of several selected events moves them all by the same amount", () => {
    const day = emptyDay([
      { id: "e1", title: "A", start: "10:00", end: "10:30", color: "", evaluation: null },
      { id: "e2", title: "B", start: "11:00", end: "12:00", color: "", evaluation: null },
      { id: "e3", title: "C", start: "13:00", end: "13:30", color: "", evaluation: null },
    ]);
    render(<Harness initialDay={day} />);
    fireEvent.click(cell(6)); // A
    fireEvent.click(cell(8), { shiftKey: true }); // A + B selected
    // Drag A (slot 6) down two slots -> +1 hour for both A and B.
    fireEvent.pointerDown(cell(6));
    fireEvent.pointerEnter(cell(8));
    fireEvent.pointerUp(window);
    const times = screen.getByTestId("event-times").textContent!;
    expect(times).toContain("e1:11:00-11:30:");
    expect(times).toContain("e2:12:00-13:00:");
    expect(times).toContain("e3:13:00-13:30:");
  });

  it("a group move that would overlap an unselected event is rejected as a whole", () => {
    const day = emptyDay([
      { id: "e1", title: "A", start: "10:00", end: "10:30", color: "", evaluation: null },
      { id: "e2", title: "B", start: "11:00", end: "12:00", color: "", evaluation: null },
      { id: "e3", title: "C", start: "12:30", end: "13:00", color: "", evaluation: null },
    ]);
    render(<Harness initialDay={day} />);
    fireEvent.click(cell(6));
    fireEvent.click(cell(8), { shiftKey: true });
    fireEvent.pointerDown(cell(6));
    fireEvent.pointerEnter(cell(8)); // B would become 12:00-13:00, over C
    fireEvent.pointerUp(window);
    const times = screen.getByTestId("event-times").textContent!;
    expect(times).toContain("e1:10:00-10:30:");
    expect(times).toContain("e2:11:00-12:00:");
  });

  it("shift+click selects every event from the last clicked one to the shift-clicked one", () => {
    const day = emptyDay([
      { id: "e1", title: "A", start: "10:00", end: "10:30", color: "#5B9BD5", evaluation: null },
      { id: "e2", title: "B", start: "11:00", end: "11:30", color: "#6FCF97", evaluation: null },
      { id: "e3", title: "C", start: "12:00", end: "12:30", color: "#6FCF97", evaluation: null },
      { id: "e4", title: "D", start: "13:00", end: "13:30", color: "#6FCF97", evaluation: null },
    ]);
    render(<Harness initialDay={day} />);
    fireEvent.click(cell(10));
    fireEvent.click(cell(6), { shiftKey: true });
    expect(cell(6).className).toContain("is-selected");
    expect(cell(8).className).toContain("is-selected");
    expect(cell(10).className).toContain("is-selected");
    expect(cell(12).className).not.toContain("is-selected");
    // A new shift+click re-ranges from the same anchor.
    fireEvent.click(cell(12), { shiftKey: true });
    expect(cell(6).className).not.toContain("is-selected");
    expect(cell(8).className).not.toContain("is-selected");
    expect(cell(10).className).toContain("is-selected");
    expect(cell(12).className).toContain("is-selected");
  });

  it("⌘+click adds an event to the selection or takes it back out", () => {
    const day = emptyDay([
      { id: "e1", title: "A", start: "10:00", end: "10:30", color: "#5B9BD5", evaluation: null },
      { id: "e2", title: "B", start: "11:00", end: "11:30", color: "#6FCF97", evaluation: null },
      { id: "e3", title: "C", start: "12:00", end: "12:30", color: "#6FCF97", evaluation: null },
    ]);
    render(<Harness initialDay={day} />);
    fireEvent.click(cell(6));
    fireEvent.click(cell(10), { metaKey: true });
    expect(cell(6).className).toContain("is-selected");
    expect(cell(8).className).not.toContain("is-selected");
    expect(cell(10).className).toContain("is-selected");
    fireEvent.click(cell(6), { metaKey: true });
    expect(cell(6).className).not.toContain("is-selected");
    expect(cell(10).className).toContain("is-selected");
  });

  it("↑ / ↓ move the selection from cell to cell (an event whole), without changing any event", () => {
    const day = emptyDay([
      { id: "e1", title: "A", start: "10:00", end: "11:00", color: "#5B9BD5", evaluation: null },
    ]);
    render(<Harness initialDay={day} />);
    const before = screen.getByTestId("event-times").textContent;
    fireEvent.click(cell(5));
    fireEvent.keyDown(window, { key: "ArrowDown" });
    // Onto the event (cells 6-7): selected whole.
    expect(cell(6).className).toContain("is-selected");
    expect(cell(5).className).not.toContain("is-cell-selected");
    fireEvent.keyDown(window, { key: "ArrowDown" });
    // Past its end, onto the empty cell 8.
    expect(cell(6).className).not.toContain("is-selected");
    expect(cell(8).className).toContain("is-cell-selected");
    fireEvent.keyDown(window, { key: "ArrowUp" });
    fireEvent.keyDown(window, { key: "ArrowUp" });
    expect(cell(5).className).toContain("is-cell-selected");
    expect(screen.getByTestId("event-times").textContent).toBe(before);
  });

  it("clicking outside the Time Box clears the selection", () => {
    render(
      <div>
        <div data-testid="outside">outside</div>
        <Harness initialDay={dayWithEvent()} />
      </div>
    );
    fireEvent.click(cell(6));
    expect(cell(6).className).toContain("is-selected");
    fireEvent.mouseDown(screen.getByTestId("outside"));
    expect(cell(6).className).not.toContain("is-selected");
  });
});

describe("C/D/E. keyboard delete for a selected event", () => {
  function dayWithEvent(): DayData {
    return emptyDay([
      { id: "e1", title: "일정", start: "10:00", end: "11:00", color: "#5B9BD5", evaluation: null },
    ]);
  }

  it("TEST C: Backspace deletes the selected event", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    fireEvent.click(cell(6));
    fireEvent.keyDown(window, { key: "Backspace" });
    expect(screen.getByTestId("event-times").textContent).toBe("");
  });

  it("TEST D: Delete deletes the selected event", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    fireEvent.click(cell(6));
    fireEvent.keyDown(window, { key: "Delete" });
    expect(screen.getByTestId("event-times").textContent).toBe("");
  });

  it("TEST E: Backspace while typing in the editor's input does NOT delete the event", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    fireEvent.click(cell(6)); // select
    fireEvent.dblClick(cell(6)); // open editor
    const titleInput = within(editorEl()).getByPlaceholderText("일정명");
    titleInput.focus();
    fireEvent.keyDown(titleInput, { key: "Backspace" });
    expect(screen.getByTestId("event-times").textContent).toContain("e1:10:00-11:00:");
  });

  it("Backspace with nothing selected does nothing", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    fireEvent.keyDown(window, { key: "Backspace" });
    expect(screen.getByTestId("event-times").textContent).toContain("e1:10:00-11:00:");
  });
});

describe("Right-click opens the editor", () => {
  function dayWithEvent(): DayData {
    return emptyDay([
      { id: "e1", title: "일정", start: "10:00", end: "11:00", color: "#5B9BD5", evaluation: null },
    ]);
  }

  it("right-clicking an existing event opens its editor, same as a double-click", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    expect(editorEl()).toBeFalsy();
    fireEvent.contextMenu(cell(6));
    expect(editorEl()).toBeTruthy();
    expect(within(editorEl()).getByPlaceholderText("일정명")).toHaveValue("일정");
  });

  it("right-clicking an empty cell does nothing (no editor, no draft created)", () => {
    render(<Harness initialDay={emptyDay()} />);
    fireEvent.contextMenu(cell(6));
    expect(editorEl()).toBeFalsy();
    expect(screen.getByTestId("event-times").textContent).toBe("");
  });
});

describe("되돌리기 (undo) — delete and cascading resize", () => {
  function dayWithEvent(): DayData {
    return emptyDay([
      { id: "e1", title: "일정", start: "10:00", end: "11:00", color: "#5B9BD5", evaluation: null },
    ]);
  }

  it("always renders the undo button, disabled before anything has been deleted", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    const undoBtn = screen.getByLabelText("되돌리기") as HTMLButtonElement;
    expect(undoBtn).toBeTruthy();
    expect(undoBtn.disabled).toBe(true);
  });

  it("deleting a selected event enables the undo button, which restores it", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    fireEvent.click(cell(6)); // select
    fireEvent.keyDown(window, { key: "Backspace" });
    expect(screen.getByTestId("event-times").textContent).toBe("");

    const undoBtn = screen.getByLabelText("되돌리기") as HTMLButtonElement;
    expect(undoBtn.disabled).toBe(false);
    fireEvent.click(undoBtn);
    expect(screen.getByTestId("event-times").textContent).toContain("e1:10:00-11:00:");
  });

  it("moving an event enables the undo button, which moves it back", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    // Drag the 10:00-11:00 event (slots 6,7) down one row to 11:00-12:00.
    fireEvent.pointerDown(cell(6));
    fireEvent.pointerEnter(cell(8));
    fireEvent.pointerUp(window);
    expect(screen.getByTestId("event-times").textContent).toContain("e1:11:00-12:00:");

    const undoBtn = screen.getByLabelText("되돌리기") as HTMLButtonElement;
    expect(undoBtn.disabled).toBe(false);
    fireEvent.click(undoBtn);
    expect(screen.getByTestId("event-times").textContent).toContain("e1:10:00-11:00:");
  });

  it("a title typed in the editor undoes as one step, back to the old title", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    fireEvent.dblClick(cell(6));
    const titleInput = within(editorEl()).getByPlaceholderText("일정명");
    fireEvent.change(titleInput, { target: { value: "회" } });
    fireEvent.change(titleInput, { target: { value: "회의" } });
    fireEvent.click(screen.getByLabelText("되돌리기"));
    expect(document.querySelector(".timetable__event-label-title")?.textContent).toBe("일정");
    expect((screen.getByLabelText("되돌리기") as HTMLButtonElement).disabled).toBe(true);
  });

  it("changing the time in the editor is undoable", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    fireEvent.dblClick(cell(6));
    const [, endSelect] = timeSelects(editorEl());
    fireEvent.change(endSelect, { target: { value: "12:00" } });
    expect(screen.getByTestId("event-times").textContent).toContain("e1:10:00-12:00:");
    fireEvent.click(screen.getByLabelText("되돌리기"));
    expect(screen.getByTestId("event-times").textContent).toContain("e1:10:00-11:00:");
  });

  it("resizing an event (no push) is undoable", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    fireEvent.pointerDown(screen.getByTestId("resize-handle-e1"));
    fireEvent.pointerEnter(cell(8)); // 11:00-11:30
    fireEvent.pointerUp(window);
    expect(screen.getByTestId("event-times").textContent).toContain("e1:10:00-11:30:");
    fireEvent.click(screen.getByLabelText("되돌리기"));
    expect(screen.getByTestId("event-times").textContent).toContain("e1:10:00-11:00:");
  });

  it("the undo button sits inline in the header (pushed right via margin-left:auto), not floating absolutely over the panel", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    fireEvent.click(cell(6));
    fireEvent.keyDown(window, { key: "Backspace" });
    const undoBtn = screen.getByLabelText("되돌리기");
    const style = getComputedStyle(undoBtn);
    expect(style.position).not.toBe("absolute");
    expect(style.marginLeft).toBe("auto");
    expect(undoBtn.closest(".timetable__header")).toBeTruthy();
  });

  it("undoing a multi-select bulk delete restores every event from that batch in one click", () => {
    const day = emptyDay([
      { id: "e1", title: "A", start: "10:00", end: "10:30", color: "#5B9BD5", evaluation: null },
      { id: "e2", title: "B", start: "11:00", end: "11:30", color: "#6FCF97", evaluation: null },
    ]);
    render(<Harness initialDay={day} />);
    // Lasso-drag from empty space over both events to multi-select them.
    fireEvent.pointerDown(cell(5));
    fireEvent.pointerEnter(cell(8));
    fireEvent.pointerUp(window);
    fireEvent.keyDown(window, { key: "Backspace" });
    expect(screen.getByTestId("event-times").textContent).toBe("");

    fireEvent.click(screen.getByLabelText("되돌리기"));
    const times = screen.getByTestId("event-times").textContent!;
    expect(times).toContain("e1:10:00-10:30:");
    expect(times).toContain("e2:11:00-11:30:");
  });

  it("the undo button becomes disabled again once the undo stack is emptied", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    fireEvent.click(cell(6));
    fireEvent.keyDown(window, { key: "Backspace" });
    fireEvent.click(screen.getByLabelText("되돌리기"));
    expect((screen.getByLabelText("되돌리기") as HTMLButtonElement).disabled).toBe(true);
  });

  it("up to 3 past deletes are kept, each undo click popping the most recent one first (LIFO)", () => {
    const day = emptyDay([
      { id: "e1", title: "A", start: "10:00", end: "10:30", color: "#5B9BD5", evaluation: null },
      { id: "e2", title: "B", start: "11:00", end: "11:30", color: "#6FCF97", evaluation: null },
    ]);
    render(<Harness initialDay={day} />);
    fireEvent.click(cell(6)); // select A
    fireEvent.keyDown(window, { key: "Backspace" }); // delete A (batch 1)
    fireEvent.click(cell(8)); // select B
    fireEvent.keyDown(window, { key: "Backspace" }); // delete B (batch 2)

    const undoBtn = screen.getByLabelText("되돌리기") as HTMLButtonElement;
    fireEvent.click(undoBtn); // pops batch 2 (B) first
    let times = screen.getByTestId("event-times").textContent!;
    expect(times).toContain("e2:11:00-11:30:");
    expect(times).not.toContain("e1:");
    expect(undoBtn.disabled).toBe(false); // batch 1 (A) is still available

    fireEvent.click(undoBtn); // pops batch 1 (A)
    times = screen.getByTestId("event-times").textContent!;
    expect(times).toContain("e1:10:00-10:30:");
    expect(undoBtn.disabled).toBe(true); // stack now empty
  });

  it("caps the undo stack at 3 batches — a 4th delete drops the oldest one", () => {
    const day = emptyDay([
      { id: "e1", title: "A", start: "07:00", end: "07:30", color: "#5B9BD5", evaluation: null },
      { id: "e2", title: "B", start: "08:00", end: "08:30", color: "#6FCF97", evaluation: null },
      { id: "e3", title: "C", start: "09:00", end: "09:30", color: "#5B9BD5", evaluation: null },
      { id: "e4", title: "D", start: "10:00", end: "10:30", color: "#6FCF97", evaluation: null },
    ]);
    render(<Harness initialDay={day} />);
    // Delete A, B, C, D one at a time — 4 batches, but only 3 fit.
    [0, 2, 4, 6].forEach((slot) => {
      fireEvent.click(cell(slot));
      fireEvent.keyDown(window, { key: "Backspace" });
    });
    expect(screen.getByTestId("event-times").textContent).toBe("");

    const undoBtn = screen.getByLabelText("되돌리기") as HTMLButtonElement;
    fireEvent.click(undoBtn); // D
    fireEvent.click(undoBtn); // C
    fireEvent.click(undoBtn); // B
    const times = screen.getByTestId("event-times").textContent!;
    expect(times).toContain("e2:"); // B restored
    expect(times).toContain("e3:"); // C restored
    expect(times).toContain("e4:"); // D restored
    expect(times).not.toContain("e1:"); // A was dropped — the stack only holds 3
    expect(undoBtn.disabled).toBe(true); // nothing left to undo
  });

  it("a cascading resize (growing into the next event, pushing everything after it) is undoable too, restoring every affected event's original time in one click", () => {
    const day = emptyDay([
      { id: "e1", title: "운동", start: "10:00", end: "11:00", color: "#5B9BD5", evaluation: null },
      { id: "e2", title: "씻기", start: "11:00", end: "12:00", color: "#6FCF97", evaluation: null },
      { id: "e3", title: "헴", start: "12:00", end: "02:00", color: "#EFE4B0", evaluation: null },
    ]);
    render(<Harness initialDay={day} />);
    const handle = screen.getByTestId("resize-handle-e1");
    fireEvent.pointerDown(handle, { clientY: 0 });
    fireEvent.pointerEnter(cell(8)); // grow e1's end 11:00 -> 11:30, cascading into e2 and e3
    fireEvent.pointerUp(window);

    let times = screen.getByTestId("event-times").textContent!;
    expect(times).toContain("e1:10:00-11:30:");
    expect(times).toContain("e2:11:30-12:30:");
    expect(times).toContain("e3:12:30-02:00:");

    const undoBtn = screen.getByLabelText("되돌리기") as HTMLButtonElement;
    expect(undoBtn.disabled).toBe(false);
    fireEvent.click(undoBtn);

    times = screen.getByTestId("event-times").textContent!;
    expect(times).toContain("e1:10:00-11:00:");
    expect(times).toContain("e2:11:00-12:00:");
    expect(times).toContain("e3:12:00-02:00:");
    expect(undoBtn.disabled).toBe(true);
  });

  it("undo pops the most recent action first even when a delete and a cascading resize are mixed (LIFO)", () => {
    const day = emptyDay([
      { id: "e1", title: "A", start: "10:00", end: "11:00", color: "#5B9BD5", evaluation: null },
      { id: "e2", title: "B", start: "11:00", end: "12:00", color: "#6FCF97", evaluation: null },
      { id: "e3", title: "C", start: "13:00", end: "14:00", color: "#EFE4B0", evaluation: null },
    ]);
    render(<Harness initialDay={day} />);
    // First action: delete C.
    fireEvent.click(cell(12)); // 13:00
    fireEvent.keyDown(window, { key: "Backspace" });
    expect(screen.getByTestId("event-times").textContent).not.toContain("e3:");

    // Second action: grow A into B, cascading.
    const handle = screen.getByTestId("resize-handle-e1");
    fireEvent.pointerDown(handle, { clientY: 0 });
    fireEvent.pointerEnter(cell(8));
    fireEvent.pointerUp(window);
    let times = screen.getByTestId("event-times").textContent!;
    expect(times).toContain("e1:10:00-11:30:");
    expect(times).toContain("e2:11:30-12:30:");

    const undoBtn = screen.getByLabelText("되돌리기") as HTMLButtonElement;
    fireEvent.click(undoBtn); // pops the resize first (most recent)
    times = screen.getByTestId("event-times").textContent!;
    expect(times).toContain("e1:10:00-11:00:");
    expect(times).toContain("e2:11:00-12:00:");
    expect(times).not.toContain("e3:"); // the earlier delete is still in effect
    expect(undoBtn.disabled).toBe(false);

    fireEvent.click(undoBtn); // now pops the delete
    times = screen.getByTestId("event-times").textContent!;
    expect(times).toContain("e3:13:00-14:00:");
    expect(undoBtn.disabled).toBe(true);
  });
});

describe("Multi-select: dragging over one or more existing events selects them all", () => {
  function dayWithTwoEvents(): DayData {
    return emptyDay([
      { id: "e1", title: "A", start: "10:00", end: "10:30", color: "#5B9BD5", evaluation: null },
      { id: "e2", title: "B", start: "11:00", end: "11:30", color: "#6FCF97", evaluation: null },
    ]);
  }

  it("a drag starting on empty space that sweeps over a single event selects it (same end state as a click)", () => {
    render(<Harness initialDay={dayWithTwoEvents()} />);
    // slot 5 = 09:30 (empty), slot 6 = 10:00 (event A).
    fireEvent.pointerDown(cell(5));
    fireEvent.pointerEnter(cell(6));
    fireEvent.pointerUp(window);
    expect(cell(6).className).toContain("is-selected");
  });

  it("a drag whose range spans two different events selects both", () => {
    render(<Harness initialDay={dayWithTwoEvents()} />);
    // slot 5 (empty) -> slot 8 sweeps across A (slot 6) and B (slot 8).
    fireEvent.pointerDown(cell(5));
    fireEvent.pointerEnter(cell(8));
    fireEvent.pointerUp(window);
    expect(cell(6).className).toContain("is-selected"); // A
    expect(cell(8).className).toContain("is-selected"); // B
  });

  it("no new event is created when the drag range contains existing events", () => {
    render(<Harness initialDay={dayWithTwoEvents()} />);
    fireEvent.pointerDown(cell(5));
    fireEvent.pointerEnter(cell(8));
    fireEvent.pointerUp(window);
    expect(editorEl()).toBeFalsy();
    const times = screen.getByTestId("event-times").textContent!;
    expect(times.split("|").length).toBe(2); // still just A and B, nothing new
  });

  it("Backspace/Delete after a multi-select drag deletes every selected event", () => {
    render(<Harness initialDay={dayWithTwoEvents()} />);
    fireEvent.pointerDown(cell(5));
    fireEvent.pointerEnter(cell(8));
    fireEvent.pointerUp(window);
    fireEvent.keyDown(window, { key: "Backspace" });
    expect(screen.getByTestId("event-times").textContent).toBe("");
  });

  it("a plain click on one event afterward still selects only that single event (multi-select doesn't linger)", () => {
    render(<Harness initialDay={dayWithTwoEvents()} />);
    fireEvent.pointerDown(cell(5));
    fireEvent.pointerEnter(cell(8));
    fireEvent.pointerUp(window);
    // Real browsers fire a trailing click after a drag's pointerup, which
    // the component deliberately ignores (see didDragMoveRef) — simulate
    // that here too before the user's next, deliberate click.
    fireEvent.click(cell(8));
    fireEvent.click(cell(6)); // plain click on A only
    expect(cell(6).className).toContain("is-selected");
    expect(cell(8).className).not.toContain("is-selected");
    fireEvent.keyDown(window, { key: "Backspace" });
    const times = screen.getByTestId("event-times").textContent!;
    expect(times).toContain("e2:11:00-11:30:"); // B survives
    expect(times).not.toContain("e1:");
  });
});

describe("F/G/H/I. empty-cell single vs double click, Confirm/ESC semantics", () => {
  it("TEST F: single click on an empty cell only selects it — no event is created", () => {
    render(<Harness initialDay={emptyDay()} />);
    fireEvent.click(cell(6));
    expect(editorEl()).toBeFalsy();
    expect(cell(6).className).toContain("is-cell-selected");
    expect(screen.getByTestId("event-times").textContent).toBe("");
  });

  it("touching a field on a new (double-clicked) draft saves it immediately", () => {
    render(<Harness initialDay={emptyDay()} />);
    fireEvent.dblClick(cell(6)); // 10:00-10:30 temporary draft, not yet saved
    expect(screen.getByTestId("event-times").textContent).toBe("");
    const editor = editorEl();
    makeAnyChange(editor); // any field change
    expect(screen.getByTestId("event-times").textContent).toContain(":10:00-10:30:");
  });

  it("the editor has no BIG toggle (BIG is gone)", () => {
    render(<Harness initialDay={emptyDay()} />);
    fireEvent.dblClick(cell(6));
    expect(within(editorEl()).queryByRole("button", { name: /^BIG/ })).toBeNull();
  });

  it("closing a new draft's editor without touching anything creates nothing", () => {
    render(<Harness initialDay={emptyDay()} />);
    fireEvent.dblClick(cell(6));
    fireEvent.keyDown(editorEl(), { key: "Escape" });
    expect(screen.getByTestId("event-times").textContent).toBe("");
    expect(editorEl()).toBeFalsy();
  });

  it("the pre-existing multi-cell drag-to-create flow still opens the editor with an unsaved draft", () => {
    render(<Harness initialDay={emptyDay()} />);
    fireEvent.pointerDown(cell(6));
    fireEvent.pointerEnter(cell(8));
    fireEvent.pointerUp(window);
    expect(screen.getByTestId("event-times").textContent).toBe("");
    makeAnyChange(editorEl());
    expect(screen.getByTestId("event-times").textContent).toContain(":10:00-11:30:");
  });
});

/** Generic "make some field change" trigger, standing in for whichever
 * concrete field a given test doesn't care about — typing a title (a new
 * event's editor has no BIG toggle). */
function makeAnyChange(editor: HTMLElement) {
  fireEvent.change(within(editor).getByPlaceholderText("일정명"), { target: { value: "x" } });
}

describe("H/I. EventEditor no longer has Confirm/Delete buttons", () => {
  function dayWithEvent(): DayData {
    return emptyDay([
      { id: "e1", title: "일정", start: "10:00", end: "11:00", color: "#5B9BD5", evaluation: null },
    ]);
  }

  it("TEST H: no Confirm button", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    fireEvent.dblClick(cell(6));
    expect(within(editorEl()).queryByText("확인")).toBeNull();
  });

  it("TEST I: no Delete button", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    fireEvent.dblClick(cell(6));
    expect(within(editorEl()).queryByText("삭제")).toBeNull();
  });
});

describe("J/K/L. every EventEditor field applies live (no confirm step)", () => {
  function dayWithEvent(): DayData {
    return emptyDay([
      { id: "e1", title: "일정", start: "10:00", end: "11:00", color: "#5B9BD5", evaluation: null },
    ]);
  }

  it("there is no color-picking UI in the editor anymore", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    fireEvent.dblClick(cell(6));
    const editor = editorEl();
    expect(document.querySelector(".event-editor__colors")).toBeNull();
    expect(
      within(editor).queryAllByRole("button", { name: /^(pink|yellow|mint|blue|lavender|taupe|white|gray)$/ })
        .length
    ).toBe(0);
  });

  it("the first-column hour labels are styled non-selectable (real computed style, via vitest css:true)", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    const label = document.querySelector(".timetable__hour-label") as HTMLElement;
    expect(label).toBeTruthy();
    expect(label.querySelector("span")?.textContent).toBeTruthy();
    expect(getComputedStyle(label).userSelect).toBe("none");
  });

  it("title changes save immediately, keystroke by keystroke", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    fireEvent.dblClick(cell(6));
    const titleInput = within(editorEl()).getByPlaceholderText("일정명");
    fireEvent.change(titleInput, { target: { value: "회의" } });
    expect(screen.getByText("회의")).toBeInTheDocument();
    expect(screen.getByTestId("event-times").textContent).toContain("e1:10:00-11:00:");
  });

  it("REST +5/-5 adjustment buttons have been removed from the editor entirely", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    fireEvent.dblClick(cell(6));
    const editor = editorEl();
    expect(within(editor).queryByText("+5")).toBeNull();
    expect(within(editor).queryByText("−5")).toBeNull();
    expect(within(editor).queryByText(/^REST/)).toBeNull();
  });
});

/** The start/end <select>s, in [start, end] order — replaces the old
 * draggable HH:mm spans (see the removed TimeValue component). */
function timeSelects(editor: HTMLElement): HTMLSelectElement[] {
  return within(editor).getAllByRole("combobox") as HTMLSelectElement[];
}

describe("M. time selection is button-style (a <select> dropdown), 30-minute increments", () => {
  function dayWithEvent(): DayData {
    return emptyDay([
      { id: "e1", title: "일정", start: "10:00", end: "11:00", color: "#5B9BD5", evaluation: null },
    ]);
  }

  it("시간 is shown as two <select> dropdowns defaulting to the event's own start/end, not free-text inputs", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    fireEvent.dblClick(cell(6));
    const editor = editorEl();
    const [startSelect, endSelect] = timeSelects(editor);
    expect(startSelect.value).toBe("10:00");
    expect(endSelect.value).toBe("11:00");
    // 30-minute increments, "00:00".."23:30" = 48 options.
    expect(within(startSelect).getAllByRole("option").length).toBe(48);
  });

  it("시간 dropdowns are pushed to the right edge of the 시간 row, aligned with BIG above", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    fireEvent.dblClick(cell(6));
    const timeControls = document.querySelector(".event-editor__time-controls") as HTMLElement;
    expect(timeControls).toBeTruthy();
    expect(getComputedStyle(timeControls).marginLeft).toBe("auto");
  });
});

describe("N/O/P/Q. start/end adjustment via the dropdowns", () => {
  function dayWithEvent(): DayData {
    return emptyDay([
      { id: "e1", title: "일정", start: "10:00", end: "11:00", color: "#5B9BD5", evaluation: null },
    ]);
  }

  it("TEST N: changing START to an earlier value moves the start back", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    fireEvent.dblClick(cell(6));
    const [startSelect] = timeSelects(editorEl());
    fireEvent.change(startSelect, { target: { value: "09:30" } });
    expect(screen.getByTestId("event-times").textContent).toContain("e1:09:30-11:00:");
  });

  it("TEST O: changing START to a later value moves the start forward", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    fireEvent.dblClick(cell(6));
    const [startSelect] = timeSelects(editorEl());
    fireEvent.change(startSelect, { target: { value: "10:30" } });
    expect(screen.getByTestId("event-times").textContent).toContain("e1:10:30-11:00:");
  });

  it("TEST P: changing END to a later value moves the end forward", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    fireEvent.dblClick(cell(6));
    const [, endSelect] = timeSelects(editorEl());
    fireEvent.change(endSelect, { target: { value: "11:30" } });
    expect(screen.getByTestId("event-times").textContent).toContain("e1:10:00-11:30:");
  });

  it("TEST Q: changing END to an earlier value moves the end back", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    fireEvent.dblClick(cell(6));
    const [, endSelect] = timeSelects(editorEl());
    fireEvent.change(endSelect, { target: { value: "10:30" } });
    expect(screen.getByTestId("event-times").textContent).toContain("e1:10:00-10:30:");
  });
});

describe("R/S. time-change validation still applies (min duration, overlap)", () => {
  it("TEST R: shrinking below 30 minutes is blocked", () => {
    const day = emptyDay([
      { id: "e1", title: "일정", start: "10:00", end: "10:30", color: "#5B9BD5", evaluation: null },
    ]);
    render(<Harness initialDay={day} />);
    fireEvent.dblClick(cell(6));
    const [startSelect] = timeSelects(editorEl());
    fireEvent.change(startSelect, { target: { value: "10:30" } }); // would make start==end (0 min)
    expect(screen.getByTestId("event-times").textContent).toContain("e1:10:00-10:30:"); // unchanged
  });

  it("TEST S: a time change that would overlap another event is blocked", () => {
    const day = emptyDay([
      { id: "e1", title: "A", start: "10:00", end: "11:00", color: "#5B9BD5", evaluation: null },
      { id: "e2", title: "B", start: "11:00", end: "12:00", color: "#6FCF97", evaluation: null },
    ]);
    render(<Harness initialDay={day} />);
    fireEvent.dblClick(cell(6)); // opens A's editor
    const [, endSelect] = timeSelects(editorEl());
    fireEvent.change(endSelect, { target: { value: "11:30" } }); // A's end 11:00 -> 11:30, overlaps B
    expect(screen.getByTestId("event-times").textContent).toContain("e1:10:00-11:00:"); // unchanged
  });
});

describe("T/U. Enter/ESC close the editor but keep whatever was already applied", () => {
  function dayWithEvent(): DayData {
    return emptyDay([
      { id: "e1", title: "일정", start: "10:00", end: "11:00", color: "#5B9BD5", evaluation: null },
    ]);
  }

  it("TEST T: Enter closes the editor, keeping live-applied changes", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    fireEvent.dblClick(cell(6));
    const editor = editorEl();
    fireEvent.change(within(editor).getByPlaceholderText("일정명"), { target: { value: "바뀐 제목" } });
    fireEvent.keyDown(editor, { key: "Enter" });
    expect(editorEl()).toBeFalsy();
    expect(screen.getByText("바뀐 제목")).toBeTruthy();
  });

  it("TEST U: ESC closes the editor, keeping live-applied changes (not a rollback)", () => {
    render(<Harness initialDay={dayWithEvent()} />);
    fireEvent.dblClick(cell(6));
    const editor = editorEl();
    fireEvent.change(within(editor).getByPlaceholderText("일정명"), { target: { value: "바뀐 제목" } });
    fireEvent.keyDown(editor, { key: "Escape" });
    expect(editorEl()).toBeFalsy();
    expect(screen.getByText("바뀐 제목")).toBeTruthy();
  });
});

describe("EventEditor via Timetable (cell grid) — remaining coverage", () => {
  it("shows the 10:07~11:42 event filling every 30-min cell it touches, with the title on the middle cell only", () => {
    const day = emptyDay([
      { id: "e1", title: "정밀", start: "10:07", end: "11:42", color: "#F2994A", evaluation: null },
    ]);
    render(<Harness initialDay={day} />);
    // touches slots 6,7,8,9
    for (const idx of [6, 7, 8, 9]) {
      expect(cell(idx).className).toContain("has-event");
    }
    const titles = screen.getAllByText("정밀");
    expect(titles.length).toBe(1); // not repeated on every cell
  });

  it("TEST E/F: a long (10-cell) event renders exactly one title element, positioned/sized against its whole region", () => {
    const day = emptyDay([
      { id: "e1", title: "일", start: "15:00", end: "20:00", color: "#5B9BD5", evaluation: null },
    ]);
    render(<Harness initialDay={day} />);
    // TEST E: exactly one title element for the whole event.
    const titleEls = document.querySelectorAll(".timetable__event-label-title");
    expect(titleEls.length).toBe(1);
    expect(titleEls[0].textContent).toBe("일");

    // TEST F: the label is NOT nested inside any single grid cell — it's a
    // sibling overlay positioned by the event's own bounding box, spanning
    // the full width (both 30-min columns) and all rows it occupies.
    const label = document.querySelector(".timetable__event-label") as HTMLElement;
    expect(label.closest(".timetable__cell")).toBeNull();
    expect(label.style.left).toBe("0%");
    expect(label.style.width).toBe("100%");
    // 15:00 is row 8 of 19, 19:30-20:00 is row 12 -> spans rows 8..12 (5 of 19 rows).
    expect(label.style.top).toBe(`${(8 / 19) * 100}%`);
    expect(label.style.height).toBe(`${(5 / 19) * 100}%`);
  });

  it("TEST G: title font-size grows with the event's cell count", () => {
    const day = emptyDay([
      { id: "short", title: "A", start: "10:00", end: "10:30", color: "#5B9BD5", evaluation: null },
      { id: "long", title: "B", start: "15:00", end: "20:00", color: "#6FCF97", evaluation: null },
    ]);
    render(<Harness initialDay={day} />);
    const shortTitle = screen.getByText("A") as HTMLElement;
    const longTitle = screen.getByText("B") as HTMLElement;
    const shortSize = parseFloat(shortTitle.style.fontSize);
    const longSize = parseFloat(longTitle.style.fontSize);
    expect(longSize).toBeGreaterThan(shortSize);
    expect(longSize).toBeLessThanOrEqual(31);
  });

  it("TEST M/9: a 60-min event with restMinutes 10 renders the internal-rest gray layer at the correct offset in its cell, under the elapsed overlay", () => {
    // 12:00-13:00 with 10min internal rest -> occupies slots for 12:00-12:30
    // and 12:30-13:00; the rest (12:50-13:00) falls inside the second slot,
    // starting at (20/30) = 2/3 of the way down that cell.
    const day = emptyDay([
      {
        id: "e1",
        title: "운동",
        start: "12:00",
        end: "13:00",
        color: "#5B9BD5",
        evaluation: null,
        restMinutes: 10,
      },
    ]);
    render(<Harness initialDay={day} now={new Date(2026, 7, 14, 11, 0)} />);
    const firstCell = cell(10); // 12:00-12:30
    const secondCell = cell(11); // 12:30-13:00
    expect(firstCell.querySelector(".timetable__cell-rest")).toBeNull();
    const restLayer = secondCell.querySelector(".timetable__cell-rest") as HTMLElement;
    expect(restLayer).toBeTruthy();
    expect(restLayer.style.top).toBe(`${(2 / 3) * 100}%`);
  });

  it("an untitled event shows a blank label, not a placeholder string", () => {
    const day = emptyDay([
      { id: "e1", title: "", start: "10:00", end: "11:00", color: "#5B9BD5", evaluation: null },
    ]);
    render(<Harness initialDay={day} />);
    expect(document.querySelector(".timetable__event-label-title")).toBeNull();
    expect(screen.queryByText("(제목 없음)")).toBeNull();
  });

  it("an evaluated event shows no evaluation UI at all (feature removed)", () => {
    const day = emptyDay([
      { id: "e1", title: "일", start: "10:00", end: "11:00", color: "#5B9BD5", evaluation: "x" },
    ]);
    render(<Harness initialDay={day} />);
    expect(document.querySelector(".timetable__event-watermark")).toBeNull();
    fireEvent.dblClick(cell(6));
    expect(within(editorEl()).queryByLabelText("circle")).toBeNull();
    expect(within(editorEl()).queryByLabelText("triangle")).toBeNull();
    expect(within(editorEl()).queryByLabelText("x")).toBeNull();
  });

  it("draws a black border only on the perimeter of a multi-cell event, never doubled on a shared edge", () => {
    // One 30-min cell per row, top to bottom: A (slot 6) directly above
    // B (slot 7), then a 3-slot event C (slots 8/9/10).
    const day = emptyDay([
      { id: "A", title: "A", start: "10:00", end: "10:30", color: "#5B9BD5", evaluation: null },
      { id: "B", title: "B", start: "10:30", end: "11:00", color: "#6FCF97", evaluation: null },
      { id: "C", title: "C", start: "11:00", end: "12:30", color: "#F2994A", evaluation: null },
    ]);
    render(<Harness initialDay={day} />);
    const a = cell(6).style;
    const b = cell(7).style;
    const c8 = cell(8).style;
    const c9 = cell(9).style;
    const c10 = cell(10).style;

    // The line between A and B is drawn once, by the upper cell (A).
    expect(a.borderBottom).toContain("1.5px");
    expect(b.borderTop).toBe("");

    // Both sides are drawn 1.5px, each pulled over the hour-label divider /
    // the table's outer border (see eventCellBorders in Timetable.tsx).
    expect(a.borderLeft).toContain("1.5px");
    expect(a.borderRight).toContain("1.5px");
    expect(a.marginLeft).toBe("-1px");
    expect(a.marginRight).toBe("-1.5px");

    // C's last cell closes it off; inside C nothing is drawn, and the faint
    // grid lines are dropped for event cells so none crosses the event.
    expect(c10.borderBottom).toContain("1.5px");
    expect(c8.borderBottom).toBe("");
    expect(c9.borderBottom).toBe("");
    expect(c8.backgroundImage).toBe("none");
    expect(c10.borderTop).toBe("");
  });
});

describe("edge resize handles", () => {
  it("the bottom edge moves the end one 30-min cell per row", () => {
    const day = emptyDay([{ id: "e1", title: "A", start: "10:00", end: "11:00", color: "", evaluation: null }]);
    render(<Harness initialDay={day} />);
    // End is slot 7 (10:30-11:00); the pointer lands on slot 10
    // (12:00-12:30) -> ends 12:30.
    fireEvent.pointerDown(screen.getByTestId("resize-handle-end-row-e1"));
    fireEvent.pointerEnter(cell(10));
    fireEvent.pointerUp(window);
    expect(screen.getByTestId("event-times").textContent).toContain("e1:10:00-12:30:");
  });

  it("the top edge moves the start one 30-min cell per row", () => {
    const day = emptyDay([{ id: "e1", title: "A", start: "10:30", end: "11:00", color: "", evaluation: null }]);
    render(<Harness initialDay={day} />);
    // Start is slot 7; the pointer lands on slot 4 (09:00) -> starts 09:00.
    fireEvent.pointerDown(screen.getByTestId("resize-handle-start-row-e1"));
    fireEvent.pointerEnter(cell(4));
    fireEvent.pointerUp(window);
    expect(screen.getByTestId("event-times").textContent).toContain("e1:09:00-11:00:");
  });

  it("there are no left/right edge handles (one column)", () => {
    const day = emptyDay([{ id: "e1", title: "A", start: "10:00", end: "11:00", color: "", evaluation: null }]);
    render(<Harness initialDay={day} />);
    expect(screen.queryByTestId("resize-handle-start-col-e1")).toBeNull();
    expect(screen.queryByTestId("resize-handle-end-col-e1")).toBeNull();
  });

  it("just under another event's bottom line, the top strip extends THAT event (pushing later ones back)", () => {
    const day = emptyDay([
      { id: "ex", title: "운동", start: "10:00", end: "11:00", color: "", evaluation: null },
      { id: "sh", title: "샤워", start: "11:00", end: "11:30", color: "", evaluation: null },
      { id: "pl", title: "계획", start: "11:30", end: "12:00", color: "", evaluation: null },
    ]);
    render(<Harness initialDay={day} />);
    // 샤워 (slot 8) sits right under 운동 (slot 7): its top strip belongs
    // to 운동's end. Dragging it to slot 9 -> 운동 ends 12:00, and 샤워/계획
    // are pushed back an hour.
    // [0] is 운동's own bottom edge (slot 7); [1] is the strip on 샤워 (slot 8).
    fireEvent.pointerDown(screen.getAllByTestId("resize-handle-end-row-ex")[1]);
    fireEvent.pointerEnter(cell(9));
    fireEvent.pointerUp(window);
    const times = screen.getByTestId("event-times").textContent!;
    expect(times).toContain("ex:10:00-12:00:");
    expect(times).toContain("sh:12:00-12:30:");
    expect(times).toContain("pl:12:30-13:00:");
    expect(screen.queryByTestId("resize-handle-start-row-sh")).toBeNull();
  });

  it("a selected event's edges win over its unselected neighbor's on the line between them", () => {
    const day = emptyDay([
      { id: "ex", title: "운동", start: "10:00", end: "11:00", color: "", evaluation: null },
      { id: "sh", title: "샤워", start: "11:00", end: "12:00", color: "", evaluation: null },
      { id: "pl", title: "계획", start: "12:00", end: "12:30", color: "", evaluation: null },
    ]);
    render(<Harness initialDay={day} />);
    fireEvent.click(cell(8));
    // Above 샤워: both strips (운동's bottom, 샤워's top) move 샤워's start.
    expect(screen.getAllByTestId("resize-handle-start-row-sh")).toHaveLength(2);
    expect(screen.queryByTestId("resize-handle-end-row-ex")).toBeNull();
    // Below 샤워: both strips move 샤워's end, none 계획's start.
    expect(screen.getAllByTestId("resize-handle-end-row-sh")).toHaveLength(2);
    expect(screen.queryByTestId("resize-handle-start-row-pl")).toBeNull();
    // Dragging the top line down shortens 샤워, not lengthens 운동.
    fireEvent.pointerDown(screen.getAllByTestId("resize-handle-start-row-sh")[0]);
    fireEvent.pointerEnter(cell(9));
    fireEvent.pointerUp(window);
    const times = screen.getByTestId("event-times").textContent!;
    expect(times).toContain("ex:10:00-11:00:");
    expect(times).toContain("sh:11:30-12:00:");
  });

  it("extending pushes only the events it runs into — a gap absorbs the push, and an event at the day's end doesn't block it", () => {
    const day = emptyDay([
      { id: "ex", title: "운동", start: "10:00", end: "11:00", color: "", evaluation: null },
      { id: "sh", title: "샤워", start: "11:00", end: "11:30", color: "", evaluation: null },
      { id: "pl", title: "계획", start: "11:30", end: "12:00", color: "", evaluation: null },
      { id: "later", title: "L", start: "13:30", end: "14:00", color: "", evaluation: null },
      { id: "sleep", title: "취침", start: "01:00", end: "02:00", color: "", evaluation: null },
    ]);
    render(<Harness initialDay={day} />);
    // 운동's end (slot 7) dragged to slot 11 (12:30-13:00): ends 13:00.
    fireEvent.pointerDown(screen.getByTestId("resize-handle-ex"));
    fireEvent.pointerEnter(cell(11));
    fireEvent.pointerUp(window);
    const times = screen.getByTestId("event-times").textContent!;
    expect(times).toContain("ex:10:00-13:00:");
    expect(times).toContain("sh:13:00-13:30:");
    expect(times).toContain("pl:13:30-14:00:");
    expect(times).toContain("later:14:00-14:30:");
    expect(times).toContain("sleep:01:00-02:00:");
  });
});

describe("evaluation colors", () => {
  it("an evaluation never changes the event's own color in the Time Box", () => {
    const day = emptyDay([
      { id: "A", title: "A", start: "07:00", end: "07:30", color: "#EAC9DD", evaluation: "circle", isBig: true },
      { id: "B", title: "B", start: "07:30", end: "08:00", color: "#EAC9DD", evaluation: "x", isBig: true },
      { id: "C", title: "C", start: "08:00", end: "08:30", color: "", evaluation: "x", isBig: true },
    ]);
    render(<Harness initialDay={day} />);
    expect(cell(0).style.backgroundColor).toBe(cell(1).style.backgroundColor);
    expect(cell(0).style.backgroundColor).not.toBe("var(--color-red)");
    expect(cell(2).style.backgroundColor).toBe("");
  });
});

describe("The old '총 X시간 Y분 남음' Time Box caption is gone — it moved to the Clock (left panel)", () => {
  it("shows no total-remaining caption in the Time Box panel anymore", () => {
    render(<Harness initialDay={emptyDay()} now={new Date(2026, 7, 14, 10, 0)} />);
    expect(screen.queryByText(/^총 .*남음$/)).toBeNull();
    expect(document.querySelector(".timetable__now-caption")).toBeNull();
  });

  it("no longer shows any gray overlay or '모든 일정' label in the grid — that's the timer's own thing now", () => {
    render(<Harness initialDay={emptyDay()} now={new Date(2026, 7, 14, 10, 0)} />);
    expect(document.querySelector(".timetable__cell-allday")).toBeNull();
    expect(screen.queryByText("모든 일정")).toBeNull();
  });
});

describe("Every event shows one label, whatever half-hour it starts on", () => {
  it("a 07:30-08:30 event (crossing an hour) shows exactly one label", () => {
    const event: EventItem = {
      id: "e1",
      title: "아이디어 정리",
      start: "07:30",
      end: "08:30",
      color: "",
      evaluation: null,
    };
    render(<Harness initialDay={emptyDay([event])} now={new Date(2026, 7, 14, 6, 0)} />);
    const labels = Array.from(document.querySelectorAll(".timetable__event-label-title")).map(
      (el) => el.textContent
    );
    expect(labels).toEqual(["아이디어 정리"]);
  });

  it("a normal (row-aligned) 1-hour event still shows exactly one label, not two", () => {
    const event: EventItem = {
      id: "e2",
      title: "정상 일정",
      start: "09:00",
      end: "10:00",
      color: "",
      evaluation: null,
    };
    render(<Harness initialDay={emptyDay([event])} now={new Date(2026, 7, 14, 6, 0)} />);
    const labels = Array.from(document.querySelectorAll(".timetable__event-label-title")).map(
      (el) => el.textContent
    );
    expect(labels).toEqual(["정상 일정"]);
  });
});

describe("copy and paste (⌘C / ⌘V)", () => {
  const times = () => screen.getByTestId("event-times").textContent!;

  it("pastes a copied event at an empty cell clicked on another day, as a new event", () => {
    const { unmount } = render(
      <Harness initialDay={emptyDay([{ id: "a", title: "운동", start: "09:00", end: "10:00", color: "", evaluation: "circle" }])} />
    );
    fireEvent.click(cell(4));
    fireEvent.keyDown(window, { key: "c", metaKey: true });
    unmount();
    // Another day: click 12:00 (slot 10), paste.
    render(<Harness initialDay={{ ...emptyDay([]), date: "2026-08-15" }} />);
    fireEvent.click(cell(10));
    fireEvent.keyDown(window, { key: "v", metaKey: true });
    expect(times()).toMatch(/^[^:]+:12:00-13:00:/);
    expect(times()).not.toContain("a:");
  });

  it("pastes several, keeping their spacing, only at a picked empty cell — never at their own times", () => {
    render(
      <Harness
        initialDay={emptyDay([
          { id: "a", title: "A", start: "09:00", end: "09:30", color: "", evaluation: null },
          { id: "b", title: "B", start: "10:00", end: "10:30", color: "", evaluation: null },
        ])}
      />
    );
    fireEvent.click(cell(4));
    fireEvent.click(cell(6), { shiftKey: true });
    fireEvent.keyDown(window, { key: "c", ctrlKey: true });
    // No empty cell picked (the copied events are still selected) ->
    // nothing pasted.
    fireEvent.keyDown(window, { key: "v", ctrlKey: true });
    expect(times().split("|")).toHaveLength(2);
    // At 13:00 (slot 12): 13:00-13:30 and 14:00-14:30.
    fireEvent.click(cell(12));
    fireEvent.keyDown(window, { key: "v", ctrlKey: true });
    const all = times().split("|");
    expect(all).toHaveLength(4);
    expect(times()).toContain(":13:00-13:30:");
    expect(times()).toContain(":14:00-14:30:");
  });
});

describe("shift+click between empty cells", () => {
  it("selects every empty cell between the two, outlined as one block", () => {
    render(<Harness initialDay={emptyDay([])} />);
    fireEvent.click(cell(10));
    fireEvent.click(cell(6), { shiftKey: true });
    const selected = [...document.querySelectorAll(".timetable__cell.is-cell-selected")].map((c) =>
      Number((c as HTMLElement).dataset.slotIndex)
    );
    expect(selected).toEqual([6, 7, 8, 9, 10]);
    expect(cell(6).classList.contains("is-cell-selected-top")).toBe(true);
    expect(cell(8).classList.contains("is-cell-selected-top")).toBe(false);
    expect(cell(10).classList.contains("is-cell-selected-bottom")).toBe(true);
    // The empty range opens the editor for a new 10:00-12:30 event.
    expect(editorEl()).toBeTruthy();
    expect(editorEl().textContent).toContain("10:00");
    expect(editorEl().textContent).toContain("12:30");
    // A plain click starts over with one cell.
    fireEvent.click(cell(3));
    expect(document.querySelectorAll(".timetable__cell.is-cell-selected")).toHaveLength(1);
  });
});

describe("event tag", () => {
  it("a tagged event shows its tag as a box on its top-left edge; an untagged one doesn't", () => {
    const day = emptyDay([
      { id: "a", title: "친구 일정", start: "10:00", end: "12:00", color: "", evaluation: null, tag: "매장" },
      { id: "b", title: "운동", start: "13:00", end: "14:00", color: "", evaluation: null },
    ]);
    render(<Harness initialDay={day} />);
    const tags = document.querySelectorAll(".timetable__event-label-tag");
    expect(tags).toHaveLength(1);
    expect(tags[0].textContent).toBe("매장");
    expect(tags[0].closest(".timetable__tag-group")).not.toBeNull();
  });

  it("back-to-back events with the same tag share one outline and one tag box", () => {
    const ev = (id: string, start: string, end: string, tag?: string): EventItem => ({ id, title: id, start, end, color: "", evaluation: null, tag });
    const day = emptyDay([
      ev("a", "10:00", "11:00", "매장"),
      ev("b", "11:00", "12:30", "매장"),
      ev("c", "12:30", "13:00", "운동"),
      ev("d", "14:00", "15:00", "매장"),
      ev("e", "15:00", "16:00"),
    ]);
    render(<Harness initialDay={day} />);
    const groups = [...document.querySelectorAll<HTMLElement>(".timetable__tag-group")];
    // a+b (joined), c (another tag), d (after a gap).
    expect(groups.map((g) => g.textContent)).toEqual(["매장", "운동", "매장"]);
    expect(groups[0].dataset.events).toBe("a b");
    expect(groups[1].dataset.events).toBe("c");
    expect(groups[2].dataset.events).toBe("d");
  });

  it("right-clicking one of several selected events tags them all at once", () => {
    const ev = (id: string, start: string, end: string): EventItem => ({ id, title: id, start, end, color: "", evaluation: null });
    const day = emptyDay([ev("e1", "10:00", "10:30"), ev("e2", "11:00", "12:00"), ev("e3", "13:00", "13:30")]);
    render(<Harness initialDay={day} />);
    fireEvent.click(cell(6)); // e1
    fireEvent.click(cell(8), { shiftKey: true }); // e1 + e2
    fireEvent.contextMenu(cell(8));
    // Not the event editor — just the tag line.
    expect(screen.queryByPlaceholderText("일정명")).toBeNull();
    fireEvent.change(screen.getByLabelText("태그 입력"), { target: { value: "매장" } });
    const groups = [...document.querySelectorAll<HTMLElement>(".timetable__tag-group")];
    expect(groups.map((g) => g.dataset.events)).toEqual(["e1", "e2"]);
    expect(groups.map((g) => g.textContent)).toEqual(["매장", "매장"]);
  });

  it("the right-click tag popup's 태그 삭제 takes the tags off all the selected events", () => {
    const ev = (id: string, start: string, end: string, tag?: string): EventItem => ({ id, title: id, start, end, color: "", evaluation: null, tag });
    const day = emptyDay([ev("e1", "10:00", "10:30", "매장"), ev("e2", "11:00", "12:00", "운동"), ev("e3", "13:00", "13:30", "매장")]);
    render(<Harness initialDay={day} />);
    fireEvent.click(cell(6));
    fireEvent.click(cell(8), { shiftKey: true }); // e1 + e2
    fireEvent.contextMenu(cell(8));
    fireEvent.click(screen.getByRole("button", { name: "태그 삭제" }));
    expect([...document.querySelectorAll<HTMLElement>(".timetable__tag-group")].map((g) => g.dataset.events)).toEqual(["e3"]);
    expect(screen.queryByLabelText("태그 입력")).toBeNull();
  });

  it("right-clicking a single event still opens its editor", () => {
    const day = emptyDay([{ id: "e1", title: "A", start: "10:00", end: "10:30", color: "", evaluation: null }]);
    render(<Harness initialDay={day} />);
    fireEvent.contextMenu(cell(6));
    expect(screen.getByPlaceholderText("일정명")).toBeTruthy();
  });
});
