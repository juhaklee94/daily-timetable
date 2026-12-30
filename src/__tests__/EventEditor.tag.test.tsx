import { describe, it, expect, vi } from "vitest";
import { render, fireEvent, screen } from "@testing-library/react";
import { EventEditor } from "../components/EventEditor/EventEditor";
import type { EventItem } from "../types";

const event: EventItem = { id: "e1", title: "친구 일정", start: "16:00", end: "18:30", color: "", evaluation: null };

describe("EventEditor tag", () => {
  it("the tag field is always shown; typing sets the tag, clearing removes it", () => {
    const onChange = vi.fn(() => true);
    render(<EventEditor event={{ ...event, tag: "매장" }} anchor={{ x: 0, y: 0 }} onChange={onChange} onClose={() => {}} dayTags={["매장"]} />);
    expect(screen.queryByLabelText("태그")).toBeNull();
    const field = screen.getByLabelText("태그 입력") as HTMLInputElement;
    fireEvent.focus(field);
    expect(field.value).toBe("매장");
    fireEvent.change(field, { target: { value: "운동" } });
    expect(onChange).toHaveBeenLastCalledWith({ ...event, tag: "운동" });
    fireEvent.change(field, { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith({ ...event, tag: undefined });
  });

  it("an empty tag line lists this day's tags, left to right; clicking one applies it", () => {
    const onChange = vi.fn(() => true);
    render(<EventEditor event={event} anchor={{ x: 0, y: 0 }} onChange={onChange} onClose={() => {}} dayTags={["매장", "운동"]} />);
    const line = screen.getByLabelText("태그 입력").closest(".event-editor__tag-field")!;
    expect([...line.querySelectorAll(".event-editor__tag-choice")].map((c) => c.textContent)).toEqual(["매장", "운동"]);
    fireEvent.click(screen.getByRole("button", { name: "운동" }));
    expect(onChange).toHaveBeenLastCalledWith({ ...event, tag: "운동" });
  });

  it("with a tag set, the line shows just that tag, as a tag box; clicking the line edits it as text", () => {
    render(<EventEditor event={{ ...event, tag: "운동" }} anchor={{ x: 0, y: 0 }} onChange={() => true} onClose={() => {}} dayTags={["매장"]} />);
    const chips = () => [...document.querySelectorAll(".event-editor__tag-choice")].map((c) => c.textContent);
    const field = screen.getByLabelText("태그 입력") as HTMLInputElement;
    expect(chips()).toEqual(["운동"]);
    expect(field.value).toBe("");
    const own = screen.getByRole("button", { name: "운동" });
    fireEvent.mouseDown(own);
    // Still there when the click lands.
    expect(own.isConnected).toBe(true);
    fireEvent.click(own);
    expect(document.activeElement).toBe(field);
    expect(chips()).toEqual([]);
    expect(field.value).toBe("운동");
  });

  it("a click on the line's empty space puts the cursor in it, and the old tags hide", () => {
    render(<EventEditor event={event} anchor={{ x: 0, y: 0 }} onChange={() => true} onClose={() => {}} dayTags={["매장"]} />);
    const field = screen.getByLabelText("태그 입력");
    expect(document.querySelector(".event-editor__tag-choice")).not.toBeNull();
    fireEvent.mouseDown(field.closest(".event-editor__tag-field")!);
    expect(document.activeElement).toBe(field);
    expect(document.querySelector(".event-editor__tag-choice")).toBeNull();
    // Leaving the line still empty brings them back.
    fireEvent.blur(field);
    expect(document.querySelector(".event-editor__tag-choice")).not.toBeNull();
  });

  it("clicking an old tag doesn't hide the list before it applies", () => {
    const onChange = vi.fn(() => true);
    render(<EventEditor event={event} anchor={{ x: 0, y: 0 }} onChange={onChange} onClose={() => {}} dayTags={["매장"]} />);
    const chip = screen.getByRole("button", { name: "매장" });
    fireEvent.mouseDown(chip);
    expect(chip.isConnected).toBe(true);
    fireEvent.click(chip);
    expect(onChange).toHaveBeenLastCalledWith({ ...event, tag: "매장" });
  });
});
