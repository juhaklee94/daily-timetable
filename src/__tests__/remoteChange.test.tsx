import { describe, it, expect } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";
import App from "../App";
import { REMOTE_CHANGE_EVENT } from "../utils/cloudSync";
import { logicalTodayISO } from "../utils/logicalToday";

// What cloudSync does when another device's edit arrives: write it to
// storage, then announce the changed keys.
function arriveFromAnotherDevice(key: string, value: unknown) {
  act(() => {
    localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new CustomEvent(REMOTE_CHANGE_EVENT, { detail: [key] }));
  });
}

describe("edits from another device show up without a reload", () => {
  it("the open day's events and note update in place", () => {
    render(<App />);
    const today = logicalTodayISO();
    arriveFromAnotherDevice("dtb:day:" + today, {
      date: today,
      big3: [],
      smallThings: [],
      timetableSettings: null,
      events: [{ id: "r1", title: "원격 일정", start: "09:00", end: "10:00" }],
      note: "원격 노트",
    });
    expect(screen.getAllByText("원격 일정").length).toBeGreaterThan(0);
    expect((document.querySelector(".app-note") as HTMLTextAreaElement).value).toBe("원격 노트");
  });

  it("calendar events update in place", () => {
    render(<App />);
    fireEvent.click(screen.getByLabelText("달력 열기"));
    const today = logicalTodayISO();
    arriveFromAnotherDevice("dtb:dateEvents", [{ id: "d1", title: "원격 기간", startDate: today, endDate: today, color: "#ff3b30" }]);
    expect(screen.getByText("원격 기간")).toBeInTheDocument();
  });
});
