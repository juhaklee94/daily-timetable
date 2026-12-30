import { describe, it, expect } from "vitest";
import type { EventItem, TimetableSettings } from "../types";
import {
  getSlots,
  getRows,
  computeEventSlotSpans,
  middleSlotIndex,
  eventBoundingBox,
  eventLabelBoxes,
  titleFontSizeForCellCount,
  slotElapsedFraction,
  slotIndexForExt,
} from "../utils/grid";
import { toExtendedMinutes } from "../utils/time";

const settings: TimetableSettings = { startTime: "07:00", endTime: "02:00" };
const RANGE_START = 420;

describe("TEST A: 07:00~02:00 => 19 rows, 38 schedule cells", () => {
  it("produces 38 half-hour slots grouped into 19 hour rows", () => {
    const slots = getSlots(settings);
    expect(slots.length).toBe(38);
    const rows = getRows(slots);
    expect(rows.length).toBe(19);
    expect(rows.every((r) => r.slotIndices.length === 2)).toBe(true);
    expect(rows[0].hourLabel).toBe("07");
    expect(rows[rows.length - 1].hourLabel).toBe("01");
  });
});

describe("TEST B: 10:00~11:30 event => 3 consecutive cells selected", () => {
  it("fills exactly the 3 half-hour cells the event spans", () => {
    const slots = getSlots(settings);
    const events: EventItem[] = [
      { id: "e1", title: "일", start: "10:00", end: "11:30", color: "#5B9BD5", evaluation: null },
    ];
    const spans = computeEventSlotSpans(events, slots, settings);
    expect(spans[0].slotIndices.length).toBe(3);
    // 10:00 is slot (10:00-07:00)/30min = 6, so slots 6,7,8 (10:00-10:30,10:30-11:00,11:00-11:30)
    expect(spans[0].slotIndices).toEqual([6, 7, 8]);
  });

  it("does not fill the cell right after the event ends", () => {
    const slots = getSlots(settings);
    const events: EventItem[] = [
      { id: "e1", title: "일", start: "10:00", end: "11:30", color: "#5B9BD5", evaluation: null },
    ];
    const spans = computeEventSlotSpans(events, slots, settings);
    expect(spans[0].slotIndices).not.toContain(9); // 11:30-12:00
  });

  it("places the title/evaluation marker on the middle filled cell", () => {
    expect(middleSlotIndex([6, 7, 8])).toBe(7);
    expect(middleSlotIndex([6, 7])).toBe(6); // even count -> lower-middle
    expect(middleSlotIndex([])).toBeNull();
  });

  it("computes the full bounding box (rows/cols) an event's cells occupy", () => {
    // 15:00~20:00 -> 10 slots spanning 5 full hour-rows, both columns.
    const start = 16; // (15:00-07:00)/30
    const indices = Array.from({ length: 10 }, (_, i) => start + i);
    const box = eventBoundingBox(indices)!;
    expect(box.topRow).toBe(8); // slot16 -> row 8
    expect(box.bottomRow).toBe(12); // slot25 -> row 12
    expect(box.leftCol).toBe(0);
    expect(box.rightCol).toBe(1);
  });

  it("a single-slot event's bounding box is confined to its own column", () => {
    const box = eventBoundingBox([7])!; // odd index -> right column
    expect(box.topRow).toBe(3);
    expect(box.bottomRow).toBe(3);
    expect(box.leftCol).toBe(1);
    expect(box.rightCol).toBe(1);
  });

  it("a 3-slot (1.5h) event uses only the wide (full-width) row for its label, not the trailing partial row", () => {
    // 10:00~11:30 -> slots 6,7,8. Row 3 has both 6 and 7 (full width); row
    // 4 only has 8 (its column-1 sibling, slot 9, belongs to something else
    // or is empty) -> the label must stay confined to row 3.
    const box = eventBoundingBox([6, 7, 8])!;
    expect(box.topRow).toBe(3);
    expect(box.bottomRow).toBe(3);
    expect(box.leftCol).toBe(0);
    expect(box.rightCol).toBe(1);
  });

  it("picks the correct wide row even when it's the second (trailing) row of the span", () => {
    // 10:30~12:00 -> slots 7,8,9. Row 3 only has 7 (partial); row 4 has
    // both 8 and 9 (full) -> label confined to row 4.
    const box = eventBoundingBox([7, 8, 9])!;
    expect(box.topRow).toBe(4);
    expect(box.bottomRow).toBe(4);
  });

  it("a 1-hour event straddling a row boundary with no full row confines the label to its FIRST cell", () => {
    // e.g. an event starting at :30 past the hour and running exactly one
    // hour touches only the right column of the first row and only the
    // left column of the second row — neither row is fully double-width,
    // so the label must not spill across the boundary; it belongs on the
    // event's first cell only.
    const box = eventBoundingBox([1, 2])!; // slot1 = row0 col1, slot2 = row1 col0
    expect(box.topRow).toBe(0);
    expect(box.bottomRow).toBe(0);
    expect(box.leftCol).toBe(1);
    expect(box.rightCol).toBe(1);
  });

  it("eventBoundingBox is null for an empty slot list", () => {
    expect(eventBoundingBox([])).toBeNull();
  });

  it("eventLabelBoxes: for a normal full-row span, returns the SAME single box as eventBoundingBox", () => {
    const start = 16;
    const indices = Array.from({ length: 10 }, (_, i) => start + i);
    const boxes = eventLabelBoxes(indices);
    expect(boxes.length).toBe(1);
    expect(boxes[0]).toEqual(eventBoundingBox(indices));
  });

  it("eventLabelBoxes: for the asymmetric 1-hour-crossing case, returns ONE independent box PER CELL (not confined to just the first)", () => {
    // Same scenario as the eventBoundingBox test above (slot1=row0 col1,
    // slot2=row1 col0) — but this time BOTH cells should get their own
    // full-title label, per the latest request ('아이디어 정리' in both).
    const boxes = eventLabelBoxes([1, 2]);
    expect(boxes.length).toBe(2);
    expect(boxes[0]).toEqual({ topRow: 0, bottomRow: 0, leftCol: 1, rightCol: 1 });
    expect(boxes[1]).toEqual({ topRow: 1, bottomRow: 1, leftCol: 0, rightCol: 0 });
  });

  it("eventLabelBoxes: a single-slot event still returns exactly one box, confined to its own column", () => {
    const boxes = eventLabelBoxes([7]);
    expect(boxes.length).toBe(1);
    expect(boxes[0]).toEqual({ topRow: 3, bottomRow: 3, leftCol: 1, rightCol: 1 });
  });

  it("eventLabelBoxes: returns an empty array for an empty slot list", () => {
    expect(eventLabelBoxes([])).toEqual([]);
  });

  it("title font size grows with cell count, then stops growing at 4 hours (8 cells)", () => {
    const one = titleFontSizeForCellCount(1);
    const five = titleFontSizeForCellCount(5);
    const eight = titleFontSizeForCellCount(8);
    expect(five).toBeGreaterThan(one);
    expect(eight).toBeGreaterThan(five);
    expect(titleFontSizeForCellCount(9)).toBe(eight);
    expect(titleFontSizeForCellCount(20)).toBe(eight);
  });

  it("manual minute-precision events still fill every cell they touch (10:07~11:42)", () => {
    const slots = getSlots(settings);
    const events: EventItem[] = [
      { id: "e1", title: "정밀", start: "10:07", end: "11:42", color: "#F2994A", evaluation: null },
    ];
    const spans = computeEventSlotSpans(events, slots, settings);
    // touches 10:00-10:30, 10:30-11:00, 11:00-11:30, 11:30-12:00
    expect(spans[0].slotIndices).toEqual([6, 7, 8, 9]);
  });
});

describe("TEST C & D: horizontal elapsed progress within a 30-min cell", () => {
  const slots = getSlots(settings);
  const slotFor = (hhmm: string) => slots[slotIndexForExt(toExtendedMinutes(hhmm, RANGE_START), slots)];

  it("TEST C: at 10:15 -> 07~09 full, 10:00-10:30 cell 50%, 10:30-11:00 cell 0%", () => {
    const now = toExtendedMinutes("10:15", RANGE_START);
    const sevenAm = slotFor("07:00");
    expect(slotElapsedFraction(sevenAm, now, false, false)).toBe(1);
    const nineAm = slotFor("09:30");
    expect(slotElapsedFraction(nineAm, now, false, false)).toBe(1);
    const tenToTenThirty = slotFor("10:00");
    expect(slotElapsedFraction(tenToTenThirty, now, false, false)).toBe(0.5);
    const tenThirtyToEleven = slotFor("10:30");
    expect(slotElapsedFraction(tenThirtyToEleven, now, false, false)).toBe(0);
  });

  it("TEST D: at 10:45 -> 10:00-10:30 full, 10:30-11:00 50%", () => {
    const now = toExtendedMinutes("10:45", RANGE_START);
    const tenToTenThirty = slotFor("10:00");
    expect(slotElapsedFraction(tenToTenThirty, now, false, false)).toBe(1);
    const tenThirtyToEleven = slotFor("10:30");
    expect(slotElapsedFraction(tenThirtyToEleven, now, false, false)).toBe(0.5);
  });

  it("a past date fills every cell completely regardless of the time value", () => {
    const s = slotFor("23:00");
    expect(slotElapsedFraction(s, 0, true, false)).toBe(1);
  });

  it("a future date leaves every cell empty regardless of the time value", () => {
    const s = slotFor("07:00");
    expect(slotElapsedFraction(s, 999999, false, true)).toBe(0);
  });
});
