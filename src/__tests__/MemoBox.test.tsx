import { useState } from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoBox } from "../components/MemoBox/MemoBox";
import { DataStore } from "../utils/storage";

function Harness({ initial = "" }) {
  const [memo, setMemo] = useState(initial);
  return (
    <>
      <MemoBox memo={memo} onChange={setMemo} />
      <div data-testid="saved">{JSON.stringify(memo)}</div>
    </>
  );
}

describe("MemoBox", () => {
  const cell = (n: number) => screen.getByLabelText(`메모 ${n}`);
  const click = (el: Element, opts: { shiftKey?: boolean } = {}) => {
    fireEvent.pointerDown(el, { button: 0, clientX: 0, clientY: 0, ...opts });
    fireEvent.pointerUp(window);
  };
  const key = (k: string, opts: { shiftKey?: boolean; metaKey?: boolean } = {}) =>
    fireEvent.keyDown(document.querySelector(".memo-box")!, { key: k, ...opts });
  const selectedCells = () =>
    [1, 2, 3, 4, 5, 6, 7, 8].filter((n) => cell(n).getAttribute("aria-selected") === "true");

  it("is 8 one-line cells, showing a saved memo's lines in order", () => {
    render(<Harness initial={"장보기\n운동"} />);
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((n) => cell(n).textContent)).toEqual(["장보기", "운동", "", "", "", "", "", ""]);
  });

  it("reads SMALL (a placeholder) in the first cell while empty", () => {
    render(<Harness />);
    expect(cell(1).textContent).toBe("SMALL");
  });

  it("a click selects a cell; a double-click edits it (no spell-check), saving each cell as its own line", () => {
    render(<Harness />);
    click(cell(3));
    expect(selectedCells()).toEqual([3]);
    expect(cell(3).tagName).toBe("DIV");
    fireEvent.doubleClick(cell(3));
    const input = cell(3) as HTMLInputElement;
    expect(input.tagName).toBe("INPUT");
    expect(input.getAttribute("spellcheck")).toBe("false");
    fireEvent.change(input, { target: { value: "c" } });
    expect(screen.getByTestId("saved").textContent).toBe(JSON.stringify("\n\nc"));
    // Enter finishes editing and moves on to the next cell.
    fireEvent.keyDown(input, { key: "Enter" });
    expect(cell(3).tagName).toBe("DIV");
    expect(selectedCells()).toEqual([4]);
    // ...from the 4th, on to the 5th (the top of the next column).
    fireEvent.doubleClick(cell(4));
    fireEvent.keyDown(cell(4), { key: "Enter" });
    expect(selectedCells()).toEqual([5]);
  });

  it("typing into a selected cell edits it right away, adding to its text", () => {
    render(<Harness initial={"장보기"} />);
    click(cell(1));
    const armed = document.activeElement as HTMLInputElement;
    expect(armed.tagName).toBe("INPUT");
    expect(armed.value).toBe("장보기");
    fireEvent.change(armed, { target: { value: "장보기 우유" } });
    expect(screen.getByTestId("saved").textContent).toBe(JSON.stringify("장보기 우유"));
    // Now editing: the field is the cell's own (labelled) text box.
    expect(cell(1)).toBe(armed);
  });

  it("⇧-click selects a range row by row (across, then down), and Backspace empties it", () => {
    render(<Harness initial={"a\nb\nc\nd\ne"} />);
    click(cell(1));
    // Rows 1–2 of both columns (cells 1, 5, 2, 6) — not 1 to 6 down the columns.
    click(cell(6), { shiftKey: true });
    expect(selectedCells()).toEqual([1, 2, 5, 6]);
    key("Backspace");
    expect(screen.getByTestId("saved").textContent).toBe(JSON.stringify("\n\nc\nd"));
  });

  it("⌘-click adds a cell to the selection or takes it out; Backspace empties them all", () => {
    render(<Harness initial={"a\nb\nc\nd\ne"} />);
    const metaClick = (el: Element) => {
      fireEvent.pointerDown(el, { button: 0, clientX: 0, clientY: 0, metaKey: true });
      fireEvent.pointerUp(window);
    };
    click(cell(1));
    metaClick(cell(3));
    metaClick(cell(5));
    expect(selectedCells()).toEqual([1, 3, 5]);
    metaClick(cell(3));
    expect(selectedCells()).toEqual([1, 5]);
    key("Backspace");
    expect(screen.getByTestId("saved").textContent).toBe(JSON.stringify("\nb\nc\nd"));
  });

  it("the arrow keys move the selection (⇧ extends it), without changing the day", () => {
    const onWindowKey = vi.fn();
    window.addEventListener("keydown", onWindowKey);
    render(<Harness />);
    click(cell(1));
    key("ArrowDown");
    expect(selectedCells()).toEqual([2]);
    key("ArrowRight");
    expect(selectedCells()).toEqual([6]);
    key("ArrowUp", { shiftKey: true });
    expect(selectedCells()).toEqual([5, 6]);
    expect(onWindowKey).not.toHaveBeenCalled();
    window.removeEventListener("keydown", onWindowKey);
  });

  it("⌘C / ⌘V copy and paste cells", () => {
    render(<Harness initial={"a\nb"} />);
    click(cell(1));
    key("ArrowDown", { shiftKey: true });
    key("c", { metaKey: true });
    click(cell(5));
    key("v", { metaKey: true });
    expect(screen.getByTestId("saved").textContent).toBe(JSON.stringify("a\nb\n\n\na\nb"));
    expect(selectedCells()).toEqual([5, 6]);
  });

  describe("dragging", () => {
    const original = document.elementFromPoint;
    const drag = (from: number, to: number) => {
      document.elementFromPoint = () => cell(to);
      fireEvent.pointerDown(cell(from), { button: 0, clientX: 0, clientY: 0 });
      fireEvent.pointerMove(window, { clientX: 0, clientY: 50 });
      fireEvent.pointerUp(window);
      document.elementFromPoint = original;
    };
    const saved = () => JSON.parse(screen.getByTestId("saved").textContent!);

    it("from an empty cell selects the cells it passes over, row by row, and moves nothing", () => {
      render(<Harness initial={"\na\n\n\nz"} />);
      drag(1, 6);
      expect(selectedCells()).toEqual([1, 2, 5, 6]);
      expect(saved()).toBe("\na\n\n\nz");
    });

    it("from a filled cell moves it onto an empty one", () => {
      render(<Harness initial={"a\n\n\n\nz"} />);
      drag(1, 6);
      expect(saved()).toBe("\n\n\n\nz\na");
      expect(selectedCells()).toEqual([6]);
    });

    it("onto a filled cell switches the two", () => {
      render(<Harness initial={"a\n\n\n\nz"} />);
      drag(1, 5);
      expect(saved()).toBe("z\n\n\n\na");
      expect(selectedCells()).toEqual([5]);
    });
  });

  it("the box in front of a cell checks it off (gray), saved with the line and kept while editing", () => {
    render(<Harness initial={"장보기\n운동"} />);
    const check = screen.getByLabelText("메모 2 완료");
    fireEvent.click(check);
    expect(check.getAttribute("aria-checked")).toBe("true");
    expect(cell(2).classList.contains("is-checked")).toBe(true);
    expect(cell(2).textContent).toBe("운동");
    expect(screen.getByTestId("saved").textContent).toBe(JSON.stringify("장보기\n[x]\t운동"));
    // Clicking the box doesn't select the cell.
    expect(selectedCells()).toEqual([]);
    fireEvent.doubleClick(cell(2));
    fireEvent.change(cell(2), { target: { value: "운동 30분" } });
    expect(screen.getByTestId("saved").textContent).toBe(JSON.stringify("장보기\n[x]\t운동 30분"));
    fireEvent.click(screen.getByLabelText("메모 2 완료"));
    expect(screen.getByTestId("saved").textContent).toBe(JSON.stringify("장보기\n운동 30분"));
  });

  it("a saved '-' (triangle) evaluation loads as x", () => {
    const mem = new Map<string, string>();
    const store = new DataStore({
      getItem: (k) => mem.get(k) ?? null,
      setItem: (k, v) => void mem.set(k, v),
      removeItem: (k) => void mem.delete(k),
      keys: () => [...mem.keys()],
    });
    mem.set(
      "dtb:day:2026-09-29",
      JSON.stringify({ date: "2026-09-29", events: [{ id: "a", title: "A", start: "09:00", end: "10:00", color: "", evaluation: "triangle", isBig: true }] })
    );
    expect(store.getDay("2026-09-29").events[0].evaluation).toBe("x");
  });

  it("a day saved with the old six-line memo loads as one text", () => {
    const mem = new Map<string, string>();
    const store = new DataStore({
      getItem: (k) => mem.get(k) ?? null,
      setItem: (k, v) => void mem.set(k, v),
      removeItem: (k) => void mem.delete(k),
      keys: () => [...mem.keys()],
    });
    mem.set("dtb:day:2026-09-29", JSON.stringify({ date: "2026-09-29", events: [], memo: ["기획안", "", "장보기", "", "", ""] }));
    expect(store.getDay("2026-09-29").memo).toBe("기획안\n장보기");
  });
});
