import { useState } from "react";
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { Timetable } from "../components/Timetable/Timetable";
import type { DayData, TimetableSettings } from "../types";
import { createEmptyDayData } from "../types";

function Harness({
  now,
  isToday = true,
  isPast = false,
  settings = { startTime: "07:00", endTime: "02:00" },
  elapsedBlur = true,
}: {
  now: Date;
  isToday?: boolean;
  isPast?: boolean;
  settings?: TimetableSettings;
  elapsedBlur?: boolean;
}) {
  const [day, setDay] = useState<DayData>(createEmptyDayData("2026-08-14"));
  return (
    <Timetable
      day={day}
      settings={settings}
      elapsedBlur={elapsedBlur}
      onSettingsChange={() => {}}
      onApplySettingsToAll={() => {}}
      eventColorIntensity={50}
      showDialNumbers={true}
      onToggleDialNumbers={() => {}}
      use24Hour={true}
      onToggle24Hour={() => {}}
      onDayChange={(updater) => setDay(updater)}
      now={now}
      isToday={isToday}
      isPast={isPast}
      compact={false}
    />
  );
}

function nowLineTopPercent(): number | null {
  const line = document.querySelector(".timetable__now-line") as HTMLElement | null;
  if (!line) return null;
  return parseFloat(line.style.top);
}

describe("Current-time indicator — old horizontal progress-fill is gone", () => {
  it("no .timetable__cell-progress elements exist anywhere", () => {
    render(<Harness now={new Date(2026, 7, 14, 10, 0)} />);
    expect(document.querySelectorAll(".timetable__cell-progress").length).toBe(0);
  });
});

describe("Current-time indicator — continuous Y position", () => {
  // Range is 07:00-02:00(+1d); the 16:00-17:00 row is the 10th row
  // (index 9, 0-based) — rows: 07,08,...,16 → 9 rows before it.
  const ROW_INDEX_16 = 9;
  const TOTAL_ROWS = 19; // 07..23 (17 rows) + 00,01 (2 rows) = 19

  function expectedPercent(rowIndex: number, fractionWithinRow: number): number {
    return ((rowIndex + fractionWithinRow) / TOTAL_ROWS) * 100;
  }

  it("16:00 -> exactly at the top of the 16:00-17:00 row", () => {
    render(<Harness now={new Date(2026, 7, 14, 16, 0)} />);
    expect(nowLineTopPercent()).toBeCloseTo(expectedPercent(ROW_INDEX_16, 0), 4);
  });

  it("16:15 -> 25% down the row", () => {
    render(<Harness now={new Date(2026, 7, 14, 16, 15)} />);
    expect(nowLineTopPercent()).toBeCloseTo(expectedPercent(ROW_INDEX_16, 0.25), 4);
  });

  it("16:30 -> exactly halfway down the row", () => {
    render(<Harness now={new Date(2026, 7, 14, 16, 30)} />);
    expect(nowLineTopPercent()).toBeCloseTo(expectedPercent(ROW_INDEX_16, 0.5), 4);
  });

  it("16:45 -> 75% down the row", () => {
    render(<Harness now={new Date(2026, 7, 14, 16, 45)} />);
    expect(nowLineTopPercent()).toBeCloseTo(expectedPercent(ROW_INDEX_16, 0.75), 4);
  });

  it("16:53 -> approximately 88.3% down the row (continuous, not snapped to the 30-min slot)", () => {
    render(<Harness now={new Date(2026, 7, 14, 16, 53)} />);
    expect(nowLineTopPercent()).toBeCloseTo(expectedPercent(ROW_INDEX_16, 53 / 60), 4);
  });

  it("17:00 -> reaches the very start of the next row (16-17 row's bottom edge)", () => {
    render(<Harness now={new Date(2026, 7, 14, 17, 0)} />);
    expect(nowLineTopPercent()).toBeCloseTo(expectedPercent(ROW_INDEX_16 + 1, 0), 4);
  });

  it("does not snap between minutes — 16:07 and 16:08 give different (close but distinct) percentages", () => {
    const { unmount } = render(<Harness now={new Date(2026, 7, 14, 16, 7)} />);
    const p1 = nowLineTopPercent();
    unmount();
    render(<Harness now={new Date(2026, 7, 14, 16, 8)} />);
    const p2 = nowLineTopPercent();
    expect(p1).not.toBe(p2);
    expect(Math.abs((p2 as number) - (p1 as number))).toBeLessThan(1);
  });

  it("has no time label or spacer — the line starts at the hour-label column's left edge", () => {
    render(<Harness now={new Date(2026, 7, 14, 16, 53)} />);
    expect(document.querySelector(".timetable__now-line-time")).toBeNull();
  });
});

describe("Current-time indicator — cross-midnight range (07:00 -> 02:00 next day)", () => {
  it("01:30 (past real midnight) is treated as inside the range, positioned near the very end", () => {
    render(<Harness now={new Date(2026, 7, 14, 1, 30)} />);
    const top = nowLineTopPercent();
    expect(top).not.toBeNull();
    expect(top as number).toBeGreaterThan(95); // 01:30 is deep into the extended tail
  });

  it("03:00 (outside the 07:00-02:00 range) hides the indicator entirely", () => {
    render(<Harness now={new Date(2026, 7, 14, 3, 0)} />);
    expect(document.querySelector(".timetable__now-line")).toBeNull();
  });

  it("06:59 (one minute before the range starts) hides the indicator", () => {
    render(<Harness now={new Date(2026, 7, 14, 6, 59)} />);
    expect(document.querySelector(".timetable__now-line")).toBeNull();
  });
});

describe("Current-time indicator — visibility rules", () => {
  it("hidden when isToday is false, even if the time-of-day is within range", () => {
    render(<Harness now={new Date(2026, 7, 14, 16, 0)} isToday={false} />);
    expect(document.querySelector(".timetable__now-line")).toBeNull();
  });

  it("shown for a normal (non-cross-midnight) full-day range too", () => {
    render(
      <Harness
        now={new Date(2026, 7, 14, 13, 30)}
        settings={{ startTime: "00:00", endTime: "24:00" }}
      />
    );
    expect(document.querySelector(".timetable__now-line")).toBeTruthy();
  });
});

describe("Current-time indicator — one continuous line, not per-column", () => {
  it("the line element is a single node spanning the whole rows width (left:0/right:0), not duplicated per column", () => {
    render(<Harness now={new Date(2026, 7, 14, 16, 30)} />);
    const lines = document.querySelectorAll(".timetable__now-line");
    expect(lines.length).toBe(1);
    const style = getComputedStyle(lines[0]);
    expect(style.left).toBe("0px");
    expect(style.right).toBe("0px");
  });

  it("has a dot and a track (the visible line itself)", () => {
    render(<Harness now={new Date(2026, 7, 14, 16, 30)} />);
    const line = document.querySelector(".timetable__now-line")!;
    expect(line.querySelector(".timetable__now-line-dot")).toBeTruthy();
    expect(line.querySelector(".timetable__now-line-track")).toBeTruthy();
  });
});

describe("Current-time indicator — does not block interactions", () => {
  it("pointer-events:none so it never intercepts clicks meant for cells underneath", () => {
    render(<Harness now={new Date(2026, 7, 14, 16, 30)} />);
    const line = document.querySelector(".timetable__now-line") as HTMLElement;
    expect(getComputedStyle(line).pointerEvents).toBe("none");
  });
});

describe("Elapsed-time gray mask", () => {
  it("exists whenever the now-line is shown, and is hidden together with it", () => {
    render(<Harness now={new Date(2026, 7, 14, 16, 30)} />);
    expect(document.querySelector(".timetable__elapsed-mask")).toBeTruthy();
  });

  it("is absent when the now-line itself is hidden (not today)", () => {
    render(<Harness now={new Date(2026, 7, 14, 16, 30)} isToday={false} />);
    expect(document.querySelector(".timetable__elapsed-mask")).toBeNull();
  });

  it("is absent when the current time is outside the displayed range", () => {
    render(<Harness now={new Date(2026, 7, 14, 3, 0)} />);
    expect(document.querySelector(".timetable__elapsed-mask")).toBeNull();
  });

  it("its height ALWAYS exactly equals the now-line's top — same underlying value, never computed separately, so the two boundaries can never drift apart", () => {
    const times: [number, number][] = [
      [16, 0],
      [16, 15],
      [16, 30],
      [16, 53],
      [9, 7],
    ];
    for (const [h, m] of times) {
      const { unmount } = render(<Harness now={new Date(2026, 7, 14, h, m)} />);
      const mask = document.querySelector(".timetable__elapsed-mask") as HTMLElement;
      const line = document.querySelector(".timetable__now-line") as HTMLElement;
      expect(mask.style.height).toBe(line.style.top);
      unmount();
    }
  });

  it("spans only the schedule area (left: the hour column's width, matching the now-line-track/label-layer — NOT the hour-label column, per the latest request), right:0, as one continuous mask", () => {
    render(<Harness now={new Date(2026, 7, 14, 16, 30)} />);
    const mask = document.querySelector(".timetable__elapsed-mask") as HTMLElement;
    const style = getComputedStyle(mask);
    expect(style.left).toBe("var(--hour-col)");
    expect(style.right).toBe("0px");
    expect(document.querySelectorAll(".timetable__elapsed-mask").length).toBe(1);
  });

  it("is positioned starting at the very top of the rows area (top:0)", () => {
    render(<Harness now={new Date(2026, 7, 14, 16, 30)} />);
    const mask = document.querySelector(".timetable__elapsed-mask") as HTMLElement;
    expect(getComputedStyle(mask).top).toBe("0px");
  });

  it("pointer-events:none — never blocks clicking/dragging/resizing underneath", () => {
    render(<Harness now={new Date(2026, 7, 14, 16, 30)} />);
    const mask = document.querySelector(".timetable__elapsed-mask") as HTMLElement;
    expect(getComputedStyle(mask).pointerEvents).toBe("none");
  });

  it("sits BELOW the red now-line in stacking order (lower z-index), so the line/dot/label stay the strongest visible element", () => {
    render(<Harness now={new Date(2026, 7, 14, 16, 30)} />);
    const mask = document.querySelector(".timetable__elapsed-mask") as HTMLElement;
    const line = document.querySelector(".timetable__now-line") as HTMLElement;
    const maskZ = Number(getComputedStyle(mask).zIndex);
    const lineZ = Number(getComputedStyle(line).zIndex);
    expect(lineZ).toBeGreaterThan(maskZ);
  });

  it("does not modify the underlying event/cell DOM structure or inline colors — it's a separate overlay, not a per-event repaint", () => {
    render(<Harness now={new Date(2026, 7, 14, 16, 30)} />);
    // The mask is a sibling overlay, not a class/style applied to cells.
    const cells = document.querySelectorAll(".timetable__cell");
    cells.forEach((c) => {
      expect(c.className).not.toMatch(/gray|elapsed|past/i);
    });
  });

  it("uses var(--color-gray-event) — the app's existing gray preset — per the latest request to switch the Time Box overlay from red to gray. Not red at all anymore, and not tied to the redIntensity slider.", () => {
    render(<Harness now={new Date(2026, 7, 14, 16, 30)} />);
    const rule = Array.from(document.styleSheets)
      .flatMap((sheet) => {
        try {
          return Array.from(sheet.cssRules);
        } catch {
          return [];
        }
      })
      .find(
        (r): r is CSSStyleRule => r instanceof CSSStyleRule && r.selectorText === ".timetable__elapsed-mask"
      );
    expect(rule?.style.background).toContain("var(--color-gray-event)");
    expect(rule?.style.background).not.toMatch(/color-red/);
  });

  it("today's elapsed part is frosted glass: a backdrop blur under a light tint, at full opacity", () => {
    render(<Harness now={new Date(2026, 7, 14, 16, 30)} />);
    const mask = document.querySelector(".timetable__elapsed-mask") as HTMLElement;
    expect(mask.className).toContain("timetable__elapsed-mask--glass");
    const style = getComputedStyle(mask);
    expect(style.opacity).toBe("1");
    expect(style.backdropFilter).toBe("blur(1.5px)");
  });

  it("with 블러 off, today's elapsed part is the plain gray layer", () => {
    render(<Harness now={new Date(2026, 7, 14, 16, 30)} elapsedBlur={false} />);
    const mask = document.querySelector(".timetable__elapsed-mask") as HTMLElement;
    expect(mask.className).not.toContain("--glass");
    expect(getComputedStyle(mask).opacity).toBe("0.4");
  });
});

describe("Current-time line thickness", () => {
  it("the track is 2.25px thick (1.5x the previous 1.5px)", () => {
    render(<Harness now={new Date(2026, 7, 14, 16, 30)} />);
    const track = document.querySelector(".timetable__now-line-track") as HTMLElement;
    expect(getComputedStyle(track).height).toBe("2.25px");
  });
});

describe("Hour-label column: no red tint, shrunk number size, always visible (no time text to collide with anymore)", () => {
  it("the hour-label column itself never gets the red mask (mask starts at left: var(--hour-col), after that column)", () => {
    render(<Harness now={new Date(2026, 7, 14, 16, 30)} />);
    const hourLabel = document.querySelector(".timetable__hour-label") as HTMLElement;
    const mask = document.querySelector(".timetable__elapsed-mask") as HTMLElement;
    // Both the hour column and the mask's left edge come from --hour-col.
    expect(getComputedStyle(hourLabel.parentElement!).gridTemplateColumns).toMatch(/^var\(--hour-col\) /);
    expect(getComputedStyle(mask).left).toBe("var(--hour-col)");
  });

  it("every row's hour number shows normally, including the one the now-line currently sits in — the moving time label was removed, so there's nothing left to collide with", () => {
    render(<Harness now={new Date(2026, 7, 14, 16, 30)} />);
    const labels = Array.from(document.querySelectorAll(".timetable__hour-label"));
    expect(labels.every((el) => el.textContent !== "")).toBe(true);
    expect(labels.some((el) => el.textContent === "16")).toBe(true);
    expect(labels.some((el) => el.textContent === "07")).toBe(true);
  });

  it("still true when the now-line itself isn't shown", () => {
    render(<Harness now={new Date(2026, 7, 14, 16, 30)} isToday={false} />);
    const labels = Array.from(document.querySelectorAll(".timetable__hour-label"));
    expect(labels.every((el) => el.textContent !== "")).toBe(true);
  });

  it("the hour-label number is 12.5px (shrinking only for very short rows)", () => {
    render(<Harness now={new Date(2026, 7, 14, 10, 0)} />);
    const rule = Array.from(document.styleSheets)
      .flatMap((sheet) => {
        try {
          return Array.from(sheet.cssRules);
        } catch {
          return [];
        }
      })
      .find(
        (r): r is CSSStyleRule =>
          r instanceof CSSStyleRule && r.selectorText === ".timetable__hour-label span"
      );
    expect(rule?.style.fontSize).toContain("12.5px");
  });
});

describe("A past day's Time Box", () => {
  it("is covered top to bottom by the elapsed gray layer", () => {
    render(<Harness now={new Date(2026, 7, 14, 10, 0)} isToday={false} isPast={true} />);
    const masks = [...document.querySelectorAll(".timetable__elapsed-mask")] as HTMLElement[];
    expect(masks.some((m) => m.style.height === "100%")).toBe(true);
  });
});
