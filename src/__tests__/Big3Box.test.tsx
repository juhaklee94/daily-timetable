import { useState } from "react";
import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { Big3Box } from "../components/Big3Box/Big3Box";

function Harness() {
  const [lines, setLines] = useState<string[]>([]);
  return (
    <>
      <Big3Box lines={lines} onChange={setLines} />
      <div data-testid="saved">{JSON.stringify(lines)}</div>
    </>
  );
}

describe("Big3Box", () => {
  const line = (n: number) => screen.getByLabelText(`BIG ${n}`);
  const click = (el: Element) => {
    fireEvent.pointerDown(el, { button: 0, clientX: 0, clientY: 0 });
    fireEvent.pointerUp(window);
  };

  it("works like the MEMO: 3 cells with check boxes; click selects, double-click edits, Enter moves down", () => {
    render(<Harness />);
    expect(line(1).textContent).toBe("BIG");
    expect(screen.getAllByRole("checkbox")).toHaveLength(3);
    expect(screen.queryByLabelText("BIG 4")).toBeNull();
    click(line(2));
    expect(line(2).getAttribute("aria-selected")).toBe("true");
    expect(line(2).tagName).toBe("DIV");
    fireEvent.doubleClick(line(2));
    fireEvent.change(line(2), { target: { value: "운동" } });
    expect(screen.getByTestId("saved").textContent).toBe(JSON.stringify(["", "운동"]));
    fireEvent.keyDown(line(2), { key: "Enter" });
    expect(line(3).getAttribute("aria-selected")).toBe("true");
  });
});
