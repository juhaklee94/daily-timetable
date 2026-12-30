import { useState } from "react";
import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoPanel } from "../components/MemoPanel/MemoPanel";
import type { DayData } from "../types";
import { createEmptyDayData } from "../types";

function Harness({ initialDay }: { initialDay: DayData }) {
  const [day, setDay] = useState(initialDay);
  return <MemoPanel day={day} onChange={(updater) => setDay(updater)} />;
}

function smallInputs(): HTMLInputElement[] {
  return screen.getAllByRole("textbox") as HTMLInputElement[];
}

describe("MemoPanel — BIG 3", () => {
  it("BIG 3 renders as read-only text, not an input", () => {
    const day = { ...createEmptyDayData("2026-08-14"), big3: ["운동", "", ""] as [string, string, string] };
    render(<Harness initialDay={day} />);
    expect(screen.getByText("운동")).toBeInTheDocument();
    expect(screen.getAllByRole("textbox").every((el) => el.closest(".memo-panel__section--grow"))).toBe(
      true
    );
  });

  it("shows all three BIG 3 slot markers, even when empty", () => {
    render(<Harness initialDay={createEmptyDayData("2026-08-14")} />);
    expect(screen.getByText("①")).toBeInTheDocument();
    expect(screen.getByText("②")).toBeInTheDocument();
    expect(screen.getByText("③")).toBeInTheDocument();
  });

  it('shows the "BIG 3 (꼭 해야하는 일)" header', () => {
    render(<Harness initialDay={createEmptyDayData("2026-08-14")} />);
    expect(screen.getByText("BIG 3", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("(꼭 해야하는 일)")).toBeInTheDocument();
  });
});

describe("MemoPanel — Small Things: fixed 8 slots (4 rows × 2 columns), no growth", () => {
  it("always renders exactly 8 inputs in 4 rows, regardless of stored data length", () => {
    render(<Harness initialDay={createEmptyDayData("2026-08-14")} />);
    expect(smallInputs().length).toBe(8);
    expect(document.querySelectorAll(".memo-panel__small-row").length).toBe(4);
  });

  it("typing into the last (8th) slot does not create a 9th", () => {
    render(<Harness initialDay={createEmptyDayData("2026-08-14")} />);
    const inputs = smallInputs();
    fireEvent.change(inputs[7], { target: { value: "여덟번째" } });
    expect(smallInputs().length).toBe(8);
    expect(smallInputs()[7].value).toBe("여덟번째");
  });

  it("ArrowDown on the last slot does nothing (no 9th slot, focus stays put)", () => {
    render(<Harness initialDay={createEmptyDayData("2026-08-14")} />);
    const inputs = smallInputs();
    inputs[7].focus();
    fireEvent.keyDown(inputs[7], { key: "ArrowDown" });
    expect(smallInputs().length).toBe(8);
    expect(document.activeElement).toBe(inputs[7]);
  });

  it("ArrowDown/ArrowUp navigate between grid rows (same column, not the adjacent index)", () => {
    render(<Harness initialDay={createEmptyDayData("2026-08-14")} />);
    const inputs = smallInputs();
    inputs[0].focus();
    fireEvent.keyDown(inputs[0], { key: "ArrowDown" });
    expect(document.activeElement).toBe(inputs[2]); // same column (left), next row
    fireEvent.keyDown(inputs[2], { key: "ArrowUp" });
    expect(document.activeElement).toBe(inputs[0]);
  });

  it("ArrowRight/ArrowLeft navigate within a row when the cursor is at the text boundary", () => {
    render(<Harness initialDay={createEmptyDayData("2026-08-14")} />);
    const inputs = smallInputs();
    inputs[0].focus();
    fireEvent.keyDown(inputs[0], { key: "ArrowRight" }); // empty input -> cursor already at end (0,0)
    expect(document.activeElement).toBe(inputs[1]);
    fireEvent.keyDown(inputs[1], { key: "ArrowLeft" });
    expect(document.activeElement).toBe(inputs[0]);
  });

  it("ArrowRight does NOT navigate away when the cursor is not at the end of the text — it moves the cursor instead", () => {
    render(<Harness initialDay={createEmptyDayData("2026-08-14")} />);
    const inputs = smallInputs();
    fireEvent.change(inputs[0], { target: { value: "hello" } });
    inputs[0].focus();
    inputs[0].setSelectionRange(2, 2); // cursor in the middle
    fireEvent.keyDown(inputs[0], { key: "ArrowRight" });
    expect(document.activeElement).toBe(inputs[0]); // stayed put
  });

  it("edge cells do not wrap around: top row + ArrowUp stays put, last column + ArrowRight stays put", () => {
    render(<Harness initialDay={createEmptyDayData("2026-08-14")} />);
    const inputs = smallInputs();
    inputs[0].focus();
    fireEvent.keyDown(inputs[0], { key: "ArrowUp" });
    expect(document.activeElement).toBe(inputs[0]);
    inputs[1].focus();
    fireEvent.keyDown(inputs[1], { key: "ArrowRight" });
    expect(document.activeElement).toBe(inputs[1]);
  });

  it("arrow-key navigation is suppressed while IME composition is active (isComposing / onCompositionStart-End), preventing focus from moving mid-composition", () => {
    render(<Harness initialDay={createEmptyDayData("2026-08-14")} />);
    const inputs = smallInputs();
    inputs[0].focus();
    fireEvent.compositionStart(inputs[0]);
    fireEvent.keyDown(inputs[0], { key: "ArrowDown", isComposing: true });
    expect(document.activeElement).toBe(inputs[0]); // navigation suppressed
    fireEvent.compositionEnd(inputs[0]);
    fireEvent.keyDown(inputs[0], { key: "ArrowDown" });
    expect(document.activeElement).toBe(inputs[2]); // navigation works again after composition ends
  });

  it("a day saved with fewer than 8 items still renders 8 slots, preserving the real values in position", () => {
    const day = { ...createEmptyDayData("2026-08-14"), smallThings: ["첫번째", "두번째"] };
    render(<Harness initialDay={day} />);
    const inputs = smallInputs();
    expect(inputs.length).toBe(8);
    expect(inputs[0].value).toBe("첫번째");
    expect(inputs[1].value).toBe("두번째");
    for (let i = 2; i < 8; i++) expect(inputs[i].value).toBe("");
  });

  it("Small Things reuses .memo-panel__section directly — same class as BIG 3 — so its left/right padding is identical, not a separately-tuned value", () => {
    render(<Harness initialDay={createEmptyDayData("2026-08-14")} />);
    const big3Section = document.querySelector(".memo-panel > .memo-panel__section") as HTMLElement;
    const smallSection = document.querySelector(".memo-panel__section--grow") as HTMLElement;
    expect(smallSection.classList.contains("memo-panel__section")).toBe(true);
    expect(getComputedStyle(smallSection).paddingLeft).toBe(getComputedStyle(big3Section).paddingLeft);
    expect(getComputedStyle(smallSection).paddingRight).toBe(getComputedStyle(big3Section).paddingRight);
  });

  it("the small-list wrapper and each row carry no horizontal padding/margin of their own — the section's inherited padding is the only inset", () => {
    render(<Harness initialDay={createEmptyDayData("2026-08-14")} />);
    const list = document.querySelector(".memo-panel__small-list") as HTMLElement;
    const row = document.querySelector(".memo-panel__small-row") as HTMLElement;
    // jsdom reports an unset padding as the bare "0" (not "0px") when no
    // rule sets it at all, vs. "0px" for an explicitly-set zero — both
    // mean "no padding", so accept either form here.
    const noPad = (v: string) => expect(["0", "0px"]).toContain(v);
    noPad(getComputedStyle(list).paddingLeft);
    noPad(getComputedStyle(list).paddingRight);
    noPad(getComputedStyle(row).paddingLeft);
    noPad(getComputedStyle(row).paddingRight);
  });

  it("each row is a 2-column grid with equal (1fr 1fr) columns, and flex:1 so all 4 rows share the available height equally", () => {
    render(<Harness initialDay={createEmptyDayData("2026-08-14")} />);
    const rows = Array.from(document.querySelectorAll(".memo-panel__small-row"));
    expect(rows.length).toBe(4);
    rows.forEach((row) => {
      const style = getComputedStyle(row as HTMLElement);
      expect(style.display).toBe("grid");
      expect(style.gridTemplateColumns).toBe("1fr 1fr");
      expect(style.flex).toContain("1");
    });
  });

  it("no scrollbar — the small-list wrapper has no overflow-y:auto/scroll", () => {
    render(<Harness initialDay={createEmptyDayData("2026-08-14")} />);
    const list = document.querySelector(".memo-panel__small-list") as HTMLElement;
    const style = getComputedStyle(list).overflowY;
    expect(style).not.toBe("auto");
    expect(style).not.toBe("scroll");
  });
});
