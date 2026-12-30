import { useState } from "react";
import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { TimeTimer } from "../components/TimeTimer/TimeTimer";
import { useUndoHistory, useUndoShortcuts } from "../hooks/useUndoHistory";
import type { DayData, TimetableSettings } from "../types";

const settings: TimetableSettings = { startTime: "07:00", endTime: "02:00" };

const initialDay: DayData = {
  date: "2026-08-14",
  big3: ["", "", ""],
  smallThings: [],
  timetableSettings: null,
  events: [{ id: "e1", title: "회의", start: "10:00", end: "11:00", color: "", evaluation: null }],
};

// The main timer wired to a shared history, the way App does it, plus a
// 되돌리기 button standing in for the Time Box's.
function Harness() {
  const [day, setDay] = useState(initialDay);
  const onDayChange = (updater: (prev: DayData) => DayData) => setDay((prev) => updater(prev));
  const history = useUndoHistory(day, onDayChange);
  useUndoShortcuts(history);
  return (
    <>
      <TimeTimer
        day={day}
        settings={settings}
        now={new Date(2026, 7, 14, 10, 30)}
        isToday
        showDialNumbers={true}
        onDayChange={onDayChange}
        onPushUndo={history.push}
      />
      <button onClick={history.undo} disabled={!history.canUndo}>
        되돌리기
      </button>
    </>
  );
}

const rename = (from: string, to: string) => {
  fireEvent.doubleClick(screen.getByText(from));
  const input = document.querySelector(".time-timer__center-edit") as HTMLInputElement;
  fireEvent.change(input, { target: { value: to } });
  fireEvent.keyDown(input, { key: "Enter" });
};

describe("undo/redo of the main timer's title edits", () => {
  it("the 되돌리기 button undoes a rename", () => {
    render(<Harness />);
    rename("회의", "주간 회의");
    fireEvent.click(screen.getByRole("button", { name: "되돌리기" }));
    expect(screen.getByText("회의")).toBeInTheDocument();
  });

  it("⌘Z undoes and ⌘⇧Z redoes", () => {
    render(<Harness />);
    rename("회의", "주간 회의");
    fireEvent.keyDown(window, { key: "z", metaKey: true });
    expect(screen.getByText("회의")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Z", metaKey: true, shiftKey: true });
    expect(screen.getByText("주간 회의")).toBeInTheDocument();
  });

  it("Ctrl+Z / Ctrl+Shift+Z work the same", () => {
    render(<Harness />);
    rename("회의", "주간 회의");
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(screen.getByText("회의")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "z", ctrlKey: true, shiftKey: true });
    expect(screen.getByText("주간 회의")).toBeInTheDocument();
  });

  it("a new change after an undo clears the redo step", () => {
    render(<Harness />);
    rename("회의", "A");
    fireEvent.keyDown(window, { key: "z", metaKey: true });
    rename("회의", "B");
    fireEvent.keyDown(window, { key: "z", metaKey: true, shiftKey: true });
    expect(screen.getByText("B")).toBeInTheDocument();
  });

  it("leaves ⌘Z to the text field while typing in one", () => {
    render(<Harness />);
    rename("회의", "주간 회의");
    fireEvent.doubleClick(screen.getByText("주간 회의"));
    const input = document.querySelector(".time-timer__center-edit") as HTMLInputElement;
    fireEvent.keyDown(input, { key: "z", metaKey: true });
    expect(document.querySelector(".time-timer__center-edit")).not.toBeNull();
    expect(input.value).toBe("주간 회의");
  });

  it("an unchanged title adds no undo step", () => {
    render(<Harness />);
    rename("회의", "회의");
    expect(screen.getByRole("button", { name: "되돌리기" })).toBeDisabled();
  });
});
