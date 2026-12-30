import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { Clock } from "../components/Clock/Clock";
import type { TimetableSettings } from "../types";

const settings: TimetableSettings = { startTime: "08:00", endTime: "20:00" };

describe("Clock — time only (the remaining-time text moved under the mini all-day dial)", () => {
  it("shows the current time", () => {
    render(<Clock now={new Date(2026, 7, 14, 9, 44)} settings={settings} />);
    const box = document.querySelector(".clock-box") as HTMLElement;
    expect(box.textContent).toBe("09:44");
  });

  it("no longer renders any remaining-time text at all", () => {
    render(<Clock now={new Date(2026, 7, 14, 9, 44)} settings={settings} />);
    expect(document.querySelector(".clock-box__remaining")).toBeNull();
    expect(document.querySelector(".clock-box")!.textContent).not.toMatch(/남음/);
  });

  it("the clock box's min-height matches the shared --clock-box-height variable used by the mini all-day dial", () => {
    render(<Clock now={new Date(2026, 7, 14, 9, 44)} settings={settings} />);
    const box = document.querySelector(".clock-box") as HTMLElement;
    expect(getComputedStyle(box).minHeight).toBe("var(--clock-box-height)");
  });
});
