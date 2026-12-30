import type { EventItem, TimetableSettings } from "../types";
import { formatHHmm, getExtendedRange } from "./time";
import { toExtendedEvents } from "./events";

export const SLOT_MINUTES = 30;

export interface Slot {
  index: number;
  /** extended-minute start/end (see time.ts) — end is exclusive. */
  start: number;
  end: number;
}

export interface GridRow {
  /** "HH" hour label for this row, e.g. "07", "00". */
  hourLabel: string;
  /** One or two slot indices — normally 2 (":00–:30" and ":30–:60"). A
   * trailing partial row (only possible if the configured range isn't a
   * whole number of hours) may have just one. */
  slotIndices: number[];
}

/** Build the flat list of 30-minute slots covering the configured range. */
export function getSlots(settings: TimetableSettings): Slot[] {
  const range = getExtendedRange(settings);
  const slots: Slot[] = [];
  let start = range.start;
  let index = 0;
  while (start < range.end) {
    const end = Math.min(start + SLOT_MINUTES, range.end);
    slots.push({ index, start, end });
    start = end;
    index += 1;
  }
  return slots;
}

/** Group slots into hour rows (two 30-minute slots per row). */
export function getRows(slots: Slot[]): GridRow[] {
  const rows: GridRow[] = [];
  for (let i = 0; i < slots.length; i += 2) {
    const first = slots[i];
    const second = slots[i + 1];
    const hourLabel = formatHHmm(first.start).slice(0, 2);
    rows.push({
      hourLabel,
      slotIndices: second ? [first.index, second.index] : [first.index],
    });
  }
  return rows;
}

/** Which slot index a given extended-minute instant falls into (clamped). */
export function slotIndexForExt(ext: number, slots: Slot[]): number {
  if (slots.length === 0) return 0;
  if (ext <= slots[0].start) return 0;
  const last = slots[slots.length - 1];
  if (ext >= last.end) return last.index;
  for (const s of slots) {
    if (ext >= s.start && ext < s.end) return s.index;
  }
  return last.index;
}

export interface EventSlotSpan {
  event: EventItem;
  extStart: number;
  extEnd: number;
  /** Every slot index this event visually fills (any overlap counts). */
  slotIndices: number[];
}

/**
 * Map each event onto the slots it visually fills. A slot is "filled" if
 * the event's time range overlaps that slot at all (even partially) — see
 * spec section 6. Manual minute-precision events (e.g. 10:07~11:42) still
 * fill every 30-min cell they touch, while the underlying EventItem keeps
 * its exact minute values for timer/overlap calculations.
 */
export function computeEventSlotSpans(
  events: EventItem[],
  slots: Slot[],
  settings: TimetableSettings
): EventSlotSpan[] {
  const extEvents = toExtendedEvents(events, settings);
  return extEvents.map((ext) => {
    const slotIndices = slots
      .filter((s) => ext.extStart < s.end && s.start < ext.extEnd)
      .map((s) => s.index);
    return { event: ext, extStart: ext.extStart, extEnd: ext.extEnd, slotIndices };
  });
}

/** The slot index roughly in the middle of an event's fill range — used to
 * decide where to draw the title/evaluation once (not on every cell). */
export function middleSlotIndex(slotIndices: number[]): number | null {
  if (slotIndices.length === 0) return null;
  const sorted = [...slotIndices].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

/**
 * The on-grid bounding box (in row/column index terms) of every cell an
 * event visually fills. Since slots alternate column parity (even index =
 * first 30-min column, odd = second) and rows pair two consecutive slots,
 * any span of 2+ contiguous slots always touches both columns; only a
 * single-slot span is confined to one column.
 */
export interface EventBoundingBox {
  topRow: number;
  bottomRow: number;
  leftCol: 0 | 1;
  rightCol: 0 | 1;
}

export function eventBoundingBox(slotIndices: number[]): EventBoundingBox | null {
  if (slotIndices.length === 0) return null;
  const sorted = [...slotIndices].sort((a, b) => a - b);
  const rowOf = (i: number) => Math.floor(i / 2);

  // Prefer rows where BOTH 30-min columns are actually filled (the "wide"
  // part of the shape) so the label never spills into a neighboring
  // partial row that may belong to empty space or a different event.
  const fullRows = [...new Set(sorted.map(rowOf))].filter(
    (r) => sorted.includes(2 * r) && sorted.includes(2 * r + 1)
  );
  if (fullRows.length > 0) {
    return {
      topRow: Math.min(...fullRows),
      bottomRow: Math.max(...fullRows),
      leftCol: 0,
      rightCol: 1,
    };
  }

  // Fallback: no fully-double-width row exists (e.g. a single cell, or a
  // short span straddling a row boundary asymmetrically, like a 1-hour
  // event that starts on the second column — its two slots land in two
  // different rows with only one column each, so there's no full row to
  // anchor a spanning label to). Rather than stretch a label across that
  // asymmetric envelope (which visually spills into whatever neighboring
  // cell isn't actually part of this event), confine the label to just
  // the event's FIRST cell.
  const first = sorted[0];
  return {
    topRow: rowOf(first),
    bottomRow: rowOf(first),
    leftCol: (first % 2) as 0 | 1,
    rightCol: (first % 2) as 0 | 1,
  };
}

/**
 * Like eventBoundingBox, but for the asymmetric-fallback case (a short
 * event straddling a row boundary with only one column filled per row,
 * e.g. a 1-hour event starting on the second column) it returns ONE box
 * PER CELL instead of confining the label to just the first — so every
 * cell the event actually occupies shows its own full title, rather than
 * leaving the other cell(s) blank. The normal (full-row) case is
 * identical to eventBoundingBox, just wrapped in a single-element array.
 */
export function eventLabelBoxes(slotIndices: number[]): EventBoundingBox[] {
  if (slotIndices.length === 0) return [];
  const sorted = [...slotIndices].sort((a, b) => a - b);
  const rowOf = (i: number) => Math.floor(i / 2);

  const fullRows = [...new Set(sorted.map(rowOf))].filter(
    (r) => sorted.includes(2 * r) && sorted.includes(2 * r + 1)
  );
  if (fullRows.length > 0) {
    return [{ topRow: Math.min(...fullRows), bottomRow: Math.max(...fullRows), leftCol: 0, rightCol: 1 }];
  }

  // Asymmetric fallback — one independent single-cell box per slot, each
  // showing the event's full title on its own.
  return sorted.map((i) => ({
    topRow: rowOf(i),
    bottomRow: rowOf(i),
    leftCol: (i % 2) as 0 | 1,
    rightCol: (i % 2) as 0 | 1,
  }));
}

/** Title font size (px) scaled by how many 30-min cells an event occupies —
 * small for a single cell, growing for longer events, and no bigger past
 * 4 hours (8 cells, ~24.6px). */
export function titleFontSizeForCellCount(count: number): number {
  const cells = Math.min(count, 8);
  return 12 + Math.max(0, cells - 1) * 1.8;
}

/**
 * Horizontal (left→right) elapsed-time fill fraction (0..1) for a single
 * 30-minute cell, given the current extended-minute time. `isPast`/`isFuture`
 * short-circuit to fully-elapsed / not-yet-elapsed for non-today dates.
 */
export function slotElapsedFraction(
  slot: Slot,
  nowExt: number,
  isPast: boolean,
  isFuture: boolean
): number {
  if (isPast) return 1;
  if (isFuture) return 0;
  if (nowExt <= slot.start) return 0;
  if (nowExt >= slot.end) return 1;
  return (nowExt - slot.start) / (slot.end - slot.start);
}

/**
 * Where an event's internal rest tail begins within a single slot, as a
 * fraction (0..1) of that slot's width. 1 means the slot is entirely the
 * event's active color (no rest reaches into it); 0 means the slot is
 * entirely internal-rest gray; a value in between means the slot is split
 * left (active color) / right (gray) at that fraction. Only meaningful for
 * a slot that is actually part of the event's fill range.
 */
export function internalRestGrayStart(
  slot: Slot,
  extStart: number,
  extEnd: number,
  restMinutes: number
): number {
  if (restMinutes <= 0) return 1;
  const activeEnd = Math.max(extStart, extEnd - restMinutes);
  const duration = slot.end - slot.start;
  if (duration <= 0) return 1;
  const fraction = (activeEnd - slot.start) / duration;
  return Math.min(Math.max(fraction, 0), 1);
}
