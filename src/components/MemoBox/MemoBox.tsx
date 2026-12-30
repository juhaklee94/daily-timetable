import { useEffect, useRef, useState } from "react";
import "./MemoBox.css";

/** How far (px) the pointer has to travel before a press counts as a drag
 * — a little wobble during a click doesn't move anything. */
const DRAG_THRESHOLD = 4;

/** A cut-off cell's text starts sliding this long after the mouse lands
 * on it, at this speed, until its end is in view. */
const SLIDE_DELAY_MS = 1000;
const SLIDE_PX_PER_SEC = 40;

/** A checked cell's line starts with this (a tab can't be typed into a
 * cell, so no typed text is ever read as checked). Moving, copying and
 * emptying a cell carry its check along with the text. */
export const CHECKED = "[x]\t";
export const parseLine = (line: string) =>
  line.startsWith(CHECKED)
    ? { checked: true, text: line.slice(CHECKED.length) }
    : { checked: false, text: line };

/** Copied cells (⌘C), kept between days: each one's text and its place
 * relative to the copied block's top-left. */
let copiedCells: { dr: number; dc: number; text: string }[] = [];

/** The main panel's bottom-left MEMO box: 8 one-line cells, 2 columns of
 * 4, filled down the left column first. Works like the timetable's cells:
 * a click selects a cell (⇧-click selects the range from the last one,
 * ⌘-click adds or removes one cell),
 * typing into it (or a double-click, or Enter) edits it, the arrow keys move the selection
 * (⇧ extends it), Backspace/Delete empties the selected cells, dragging
 * from a filled cell moves the selected cells (swapping with filled cells
 * in the way), dragging from an empty one selects the cells it passes
 * over (row by row, like ⇧-click), and ⌘C / ⌘V copy and paste them. The box in front of each
 * cell checks it off (its text turns gray). The memo is still saved as
 * one text — cell i is its line i — so a memo typed before the split
 * shows its lines in the cells, in order. */
export function MemoBox({
  ref,
  memo,
  onChange,
  rows = 4,
  cols = 2,
  label = "메모",
  placeholder = "SMALL",
  className,
}: {
  ref?: React.Ref<HTMLDivElement>;
  memo: string;
  onChange: (memo: string) => void;
  /** The grid (numbered down the left column first) — the BIG 3 box
   * (Big3Box) is the same box, 1 column of 3. */
  rows?: number;
  cols?: number;
  /** Each cell reads "<label> n". */
  label?: string;
  placeholder?: string;
  className?: string;
}) {
  const ROWS = rows;
  const CELLS = rows * cols;
  const rowOf = (i: number) => i % ROWS;
  const colOf = (i: number) => Math.floor(i / ROWS);
  const cellAt = (row: number, col: number) =>
    row >= 0 && row < ROWS && col >= 0 && col < cols ? col * ROWS + row : -1;
  const lines = memo.split("\n");
  const cells = Array.from({ length: CELLS }, (_, i) => lines[i] ?? "");
  const [selected, setSelected] = useState<number[]>([]);
  // Where the selection started, and the cell it now ends on (⇧-click
  // and ⇧-arrows move this end).
  const [anchor, setAnchor] = useState<number | null>(null);
  const [end, setEnd] = useState(0);
  const [editing, setEditing] = useState<number | null>(null);
  // The cell under the mouse whose text is cut off ("…"): a second after
  // the mouse lands, its text slides left to show the hidden rest.
  const slideRef = useRef<{ el: HTMLElement; timer: number; frame: number } | null>(null);
  const stopSlide = () => {
    const s = slideRef.current;
    if (!s) return;
    clearTimeout(s.timer);
    cancelAnimationFrame(s.frame);
    s.el.classList.remove("is-sliding");
    s.el.scrollLeft = 0;
    slideRef.current = null;
  };
  const startSlide = (el: HTMLElement) => {
    stopSlide();
    const s = { el, timer: 0, frame: 0 };
    slideRef.current = s;
    s.timer = window.setTimeout(() => {
      el.classList.add("is-sliding");
      const distance = el.scrollWidth - el.clientWidth;
      const start = performance.now();
      const step = (now: number) => {
        el.scrollLeft = Math.min(distance, ((now - start) / 1000) * SLIDE_PX_PER_SEC);
        if (el.scrollLeft < distance) s.frame = requestAnimationFrame(step);
      };
      s.frame = requestAnimationFrame(step);
    }, SLIDE_DELAY_MS);
  };
  useEffect(() => stopSlide, []);
  // While dragging from a filled cell: that cell and the one now under
  // the pointer.
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null);
  const pressRef = useRef<{
    index: number;
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  // The text field in the selected (or edited) cell.
  const inputRef = useRef<HTMLInputElement | null>(null);
  // The selected cell (the anchor) holds a text field even before it's
  // edited — caret hidden — so typing goes straight into it (Korean
  // included: its first syllable is composed right there, not lost).
  const armed = editing === null && selected.length > 0 ? anchor : null;
  const inputCell = editing ?? armed;
  // Keep that field focused (a click on the cell focuses the box itself).
  useEffect(() => {
    const input = inputRef.current;
    if (inputCell === null || !input || document.activeElement === input)
      return;
    input.focus();
    // Typing adds to the end of what's there.
    input.setSelectionRange(input.value.length, input.value.length);
  });

  /** Saves the cells — lines beyond the 8 cells kept as they were, empty
   * cells at the end not saved as trailing line breaks. */
  const save = (next: string[]) => {
    const all = [...next, ...lines.slice(CELLS)];
    while (all.length > 0 && all[all.length - 1] === "") all.pop();
    onChange(all.join("\n"));
  };
  /** Sets cell i's text and its check. */
  const setCell = (i: number, value: string, checked: boolean) => {
    const next = [...cells];
    next[i] = (checked ? CHECKED : "") + value;
    save(next);
  };

  const select = (indices: number[], newAnchor: number | null) => {
    setSelected(indices);
    setAnchor(newAnchor);
    if (newAnchor !== null) setEnd(newAnchor);
  };
  /** Selects every cell from the anchor to `to` — in cell order, or
   * (⇧-click) row by row: across each row, top to bottom. */
  const extendTo = (to: number, byRow = false) => {
    if (anchor === null) return;
    setSelected(byRow ? rowRange(anchor, to) : range(anchor, to));
    setEnd(to);
  };
  const rowRange = (a: number, b: number) => {
    const pos = (i: number) => rowOf(i) * cols + colOf(i);
    return range(pos(a), pos(b))
      .map((p) => cellAt(Math.floor(p / cols), p % cols))
      .sort((x, y) => x - y);
  };
  /** Every cell from a to b, in cell order. */
  const range = (a: number, b: number) => {
    const lo = Math.min(a, b);
    return Array.from({ length: Math.abs(a - b) + 1 }, (_, k) => lo + k);
  };

  /** Where each selected cell lands when moved by (dr, dc) — or null if
   * any would leave the grid. */
  const moveTargets = (dr: number, dc: number) => {
    const targets = selected.map((i) => cellAt(rowOf(i) + dr, colOf(i) + dc));
    return targets.some((t) => t < 0) ? null : targets;
  };
  /** Moves the selected cells; filled cells in the way switch places
   * with them (into the cells they leave). */
  const moveSelected = (dr: number, dc: number) => {
    const targets = moveTargets(dr, dc);
    if (!targets) return;
    const next = [...cells];
    const displaced = targets.filter((t) => !selected.includes(t)).sort((a, b) => a - b);
    const freed = selected.filter((i) => !targets.includes(i)).sort((a, b) => a - b);
    displaced.forEach((t, k) => (next[freed[k]] = cells[t]));
    selected.forEach((i, k) => (next[targets[k]] = cells[i]));
    save(next);
    const newAnchor =
      anchor === null
        ? targets[0]
        : (targets[selected.indexOf(anchor)] ?? targets[0]);
    select(targets, newAnchor);
  };

  const dragDelta = drag
    ? {
        dr: rowOf(drag.over) - rowOf(drag.from),
        dc: colOf(drag.over) - colOf(drag.from),
      }
    : null;
  const isMoving = !!dragDelta && (dragDelta.dr !== 0 || dragDelta.dc !== 0);
  const dropTargets = isMoving ? moveTargets(dragDelta.dr, dragDelta.dc) : null;

  // Dragging: from a filled cell it moves the selection; from an empty
  // one it selects from that cell to the one under the pointer.
  useEffect(() => {
    const cellUnder = (x: number, y: number) => {
      const el = document
        .elementFromPoint?.(x, y)
        ?.closest?.("[data-memo-cell]");
      return el && boxRef.current?.contains(el)
        ? Number(el.getAttribute("data-memo-cell"))
        : -1;
    };
    const onMove = (e: PointerEvent) => {
      const press = pressRef.current;
      if (!press) return;
      if (
        !press.moved &&
        Math.hypot(e.clientX - press.x, e.clientY - press.y) < DRAG_THRESHOLD
      )
        return;
      press.moved = true;
      const over = cellUnder(e.clientX, e.clientY);
      if (over < 0) return;
      if (cells[press.index] !== "") {
        setDrag({ from: press.index, over });
        return;
      }
      setSelected(rowRange(press.index, over));
      setAnchor(press.index);
      setEnd(over);
    };
    const onUp = () => {
      const press = pressRef.current;
      pressRef.current = null;
      if (!press) return;
      if (press.moved) {
        if (isMoving) moveSelected(dragDelta.dr, dragDelta.dc);
      } else {
        // A plain click (no drag) on a cell of a bigger selection selects
        // just that cell.
        select([press.index], press.index);
      }
      setDrag(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  });

  const onCellPointerDown = (i: number, e: React.PointerEvent) => {
    if (editing === i || e.button !== 0) return;
    // Keep the focus on the box (not the text), so the keys below work.
    e.preventDefault();
    if (editing !== null) setEditing(null);
    boxRef.current?.focus();
    if (e.shiftKey && anchor !== null) {
      extendTo(i, true);
      return;
    }
    // ⌘+click adds the cell to the selection, or takes it back out.
    if (e.metaKey) {
      if (selected.includes(i)) {
        const rest = selected.filter((c) => c !== i);
        select(rest, rest.length > 0 ? rest[rest.length - 1] : null);
      } else select([...selected, i].sort((a, b) => a - b), i);
      return;
    }
    if (!selected.includes(i)) select([i], i);
    pressRef.current = { index: i, x: e.clientX, y: e.clientY, moved: false };
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    // While editing, the text field has the keys — except Enter / Escape,
    // which finish editing.
    if (editing !== null) {
      // Not mid-composition (Korean): that Enter just finishes the syllable.
      if (e.nativeEvent.isComposing) return;
      if (e.key === "Enter" || e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        // Enter moves on to the next cell (down the column, then on to the
        // top of the next: 4 -> 5); the last cell just stays selected.
        if (e.key === "Enter" && editing < CELLS - 1)
          select([editing + 1], editing + 1);
        setEditing(null);
      }
      return;
    }
    if (selected.length === 0 || anchor === null) return;
    const mod = e.metaKey || e.ctrlKey;
    const arrow = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    }[e.key];
    let handled = true;
    if (arrow && !mod && !e.altKey) {
      // ⇧ moves the selection's end; otherwise a single cell moves on
      // from the anchor.
      const from = e.shiftKey ? end : anchor;
      const to = cellAt(rowOf(from) + arrow[0], colOf(from) + arrow[1]);
      if (to >= 0) {
        if (e.shiftKey) extendTo(to);
        else select([to], to);
      }
    } else if ((e.key === "Backspace" || e.key === "Delete") && !mod) {
      const next = [...cells];
      for (const i of selected) next[i] = "";
      save(next);
    } else if (e.key === "Enter" && !mod) {
      setEditing(anchor);
    } else if (e.key === "Escape") {
      select([], null);
    } else if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "c") {
      const top = Math.min(...selected.map(rowOf));
      const left = Math.min(...selected.map(colOf));
      copiedCells = selected.map((i) => ({
        dr: rowOf(i) - top,
        dc: colOf(i) - left,
        text: cells[i],
      }));
    } else if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "v") {
      if (copiedCells.length === 0) return;
      // Into the selection's top-left; nothing is pasted if any cell would
      // fall outside the grid.
      const top = Math.min(...selected.map(rowOf));
      const left = Math.min(...selected.map(colOf));
      const targets = copiedCells.map((c) => cellAt(top + c.dr, left + c.dc));
      if (targets.some((t) => t < 0)) return;
      const next = [...cells];
      copiedCells.forEach((c, k) => (next[targets[k]] = c.text));
      save(next);
      select(targets, targets[0]);
    } else {
      handled = false;
    }
    // Handled here — not also by the day's own shortcuts (← / → change
    // the day, Backspace and ⌘C / ⌘V act on the timetable's selection).
    if (handled) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  return (
    <div
      ref={(el) => {
        boxRef.current = el;
        if (typeof ref === "function") ref(el);
        else if (ref)
          (ref as React.RefObject<HTMLDivElement | null>).current = el;
      }}
      className={"memo-box" + (className ? " " + className : "")}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onBlur={(e) => {
        // Clicking anywhere else clears the selection.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          select([], null);
          setEditing(null);
        }
      }}
    >
      {cells.map((line, i) => {
        const { checked, text } = parseLine(line);
        const isSelected = selected.includes(i);
        const className =
          "memo-box__cell" +
          (checked ? " is-checked" : "") +
          (isSelected ? " is-selected" : "") +
          (dropTargets?.includes(i) ? " is-drop" : "") +
          (isMoving && !dropTargets && isSelected ? " is-blocked" : "");
        const isEditing = editing === i;
        const hasInput = inputCell === i;
        return (
          <div
            key={i}
            className={className}
            data-memo-cell={i}
            role="gridcell"
            aria-label={isEditing ? undefined : `${label} ${i + 1}`}
            aria-selected={isSelected}
            onPointerDown={(e) => {
              stopSlide();
              onCellPointerDown(i, e);
            }}
            onDoubleClick={() => setEditing(i)}
            onMouseEnter={(e) => {
              const t = e.currentTarget.querySelector<HTMLElement>(".memo-box__text");
              if (t && !isEditing && t.scrollWidth > t.clientWidth) startSlide(t);
            }}
            onMouseLeave={stopSlide}
          >
            <button
              type="button"
              className="memo-box__check"
              role="checkbox"
              aria-checked={checked}
              aria-label={`메모 ${i + 1} 완료`}
              tabIndex={-1}
              // Its own click — not a press on the cell (no select / drag).
              onPointerDown={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              onClick={() => setCell(i, text, !checked)}
            >
              {checked && (
                <svg viewBox="0 0 12 12" aria-hidden="true">
                  <path d="M2.5 6.2 5 8.7 9.8 3.2" />
                </svg>
              )}
            </button>
            {hasInput ? (
              <input
                ref={inputRef}
                className={"memo-box__text" + (isEditing ? "" : " is-armed")}
                value={text}
                aria-label={isEditing ? `${label} ${i + 1}` : undefined}
                placeholder={i === 0 && memo === "" ? placeholder : undefined}
                // No red squiggles under typos.
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="off"
                onChange={(e) => {
                  // The first key typed into a selected cell starts editing it.
                  if (!isEditing) setEditing(i);
                  setCell(i, e.target.value, checked);
                }}
              />
            ) : (
              <span className="memo-box__text">
                {text ||
                  (i === 0 && memo === "" ? (
                    <span className="memo-box__placeholder">{placeholder}</span>
                  ) : null)}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
