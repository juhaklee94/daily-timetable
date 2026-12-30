import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { EventEditor } from "../components/EventEditor/EventEditor";
import type { EventItem } from "../types";

const event: EventItem = { id: "e1", title: "점심", start: "13:00", end: "13:30", color: "", evaluation: null };

describe("글자색 picker", () => {
  it("sets a palette color", () => {
    const onChange = vi.fn(() => true);
    const { rerender } = render(
      <EventEditor event={event} anchor={{ x: 0, y: 0 }} onChange={onChange} onClose={() => {}} dayTags={[]} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "글자색" }));
    fireEvent.click(screen.getByRole("button", { name: "#ff5233" }));
    expect(onChange).toHaveBeenLastCalledWith({ ...event, textColor: "#ff5233" });

    rerender(
      <EventEditor event={{ ...event, textColor: "#ff5233" }} anchor={{ x: 0, y: 0 }} onChange={onChange} onClose={() => {}} dayTags={[]} />,
    );
    expect((screen.getByPlaceholderText("일정명") as HTMLInputElement).style.color).toBe("rgb(255, 82, 51)");
    fireEvent.click(screen.getByRole("button", { name: "글자색" }));
    fireEvent.click(screen.getByRole("button", { name: "기본 색" }));
    expect(onChange).toHaveBeenLastCalledWith({ ...event, textColor: undefined });
  });
});

import { TimerDial } from "../components/TimeTimer/TimerDial";

describe("center timer title 글자색", () => {
  it("fills the title with the event's text color, ink when unset", () => {
    const { container, rerender } = render(<TimerDial size={400} fraction={0.5} color="red" centerText="점심" centerTextColor="#1186cf" />);
    const title = () => [...container.querySelectorAll("text")].find((t) => t.textContent === "점심")!;
    expect(title().getAttribute("fill")).toBe("#1186cf");
    rerender(<TimerDial size={400} fraction={0.5} color="red" centerText="점심" />);
    expect(title().getAttribute("fill")).toBe("var(--color-ink)");
  });
});
