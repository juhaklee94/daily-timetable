import { useState } from "react";
import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { TimeTimer } from "../components/TimeTimer/TimeTimer";
import { oneHourRowScale } from "../components/TimeTimer/TimerDial";
import type { DayData, TimetableSettings } from "../types";

const settings: TimetableSettings = { startTime: "07:00", endTime: "02:00" };

// The big remaining time is the whole minutes left ("45") — match it by
// its own class, so it's never confused with a dial number.
const clock = (t: string) => (_: string, el: Element | null) =>
  !!el?.classList.contains("timer-dial__min-number") && el.textContent === t;

function dayWithMeetingAndGap(): DayData {
  return {
    date: "2026-08-14",
    big3: ["", "", ""],
    smallThings: [],
    timetableSettings: null,
    events: [
      { id: "e1", title: "일", start: "10:30", end: "12:15", color: "#5B9BD5", evaluation: null },
      { id: "e2", title: "오후 미팅", start: "13:45", end: "15:00", color: "#6FCF97", evaluation: null },
    ],
  };
}

describe("SMALL TIMER decomposition (spec TEST A-D)", () => {
  function dayWithLongEvent(remainingFromNow: number, now: Date): DayData {
    const end = new Date(now.getTime() + remainingFromNow * 60000);
    const fmt = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    return {
      date: "2026-08-14",
      big3: ["", "", ""],
      smallThings: [],
      timetableSettings: null,
      events: [
        { id: "e1", title: "일", start: fmt(now), end: fmt(end), color: "#5B9BD5", evaluation: null },
      ],
    };
  }

  it("A: remaining 19 -> MAIN 19, no small timers", () => {
    const now = new Date(2026, 7, 14, 13, 0);
    render(<TimeTimer day={dayWithLongEvent(19, now)} settings={settings} now={now} isToday
        showDialNumbers={true}
      />);
    expect(document.querySelectorAll(".time-timer__overflow").length).toBe(0);
    expect(screen.getByText(clock("19"))).toBeInTheDocument();
  });

  it("B: remaining 79 -> MAIN 60 + SMALL[19]", () => {
    const now = new Date(2026, 7, 14, 13, 0);
    render(<TimeTimer day={dayWithLongEvent(79, now)} settings={settings} now={now} isToday
        showDialNumbers={true}
      />);
    // Queued (red) 1H circles; the hour on the dial is a gray one ahead.
    const smallDials = document.querySelectorAll(".time-timer__small-hour:not(.time-timer__small-hour--used)");
    expect(smallDials.length).toBe(1);
    expect(document.querySelectorAll(".time-timer__small-hour").length).toBe(2);
    expect(screen.getByText(clock("19"))).toBeInTheDocument();
  });

  it("C: remaining 139 -> MAIN 60 + SMALL[60, 19]", () => {
    const now = new Date(2026, 7, 14, 13, 0);
    render(<TimeTimer day={dayWithLongEvent(139, now)} settings={settings} now={now} isToday
        showDialNumbers={true}
      />);
    const smallDials = document.querySelectorAll(".time-timer__small-hour:not(.time-timer__small-hour--used)");
    expect(smallDials.length).toBe(2);
    expect(screen.getByText(clock("19"))).toBeInTheDocument();
  });

  it("D: remaining 150 -> MAIN 60 + SMALL[60, 30]", () => {
    const now = new Date(2026, 7, 14, 13, 0);
    render(<TimeTimer day={dayWithLongEvent(150, now)} settings={settings} now={now} isToday
        showDialNumbers={true}
      />);
    const smallDials = document.querySelectorAll(".time-timer__small-hour:not(.time-timer__small-hour--used)");
    expect(smallDials.length).toBe(2);
    expect(screen.getByText(clock("30"))).toBeInTheDocument();
  });
});

describe("B. TimeTimer wiring", () => {
  it("shows the active event's title and remaining time at 10:30 (60+45)", () => {
    render(
      <TimeTimer
        day={dayWithMeetingAndGap()}
        settings={settings}
        now={new Date(2026, 7, 14, 10, 30)}
        isToday
        showDialNumbers={true}
      />
    );
    expect(screen.getByText("일")).toBeInTheDocument();
    expect(screen.getByText(clock("45"))).toBeInTheDocument();
  });

  it("shows the event title small on top and the remaining time big under it", () => {
    render(
      <TimeTimer
        day={dayWithMeetingAndGap()}
        settings={settings}
        now={new Date(2026, 7, 14, 10, 30)}
        isToday
        showDialNumbers={true}
      />
    );
    const title = screen.getByText("일");
    const remaining = screen.getByText(clock("45"));
    // size=400, cy=200 (+ the 0.0364 x size = 14.56 drop): the title at
    // cy - 0.2132 x size (129.28) at 0.058 x size; the remaining time's
    // middle at cy - 0.056 x size (192.16), bigger.
    expect(parseFloat(title.getAttribute("y")!)).toBeCloseTo(129.28);
    expect(parseFloat(title.getAttribute("font-size")!)).toBeCloseTo(23.2);
    // Drawn on its baseline, 0.36 x its font size below that middle line.
    const remainingFont = parseFloat(remaining.getAttribute("font-size")!);
    expect(parseFloat(remaining.getAttribute("y")!)).toBeCloseTo(192.16 + remainingFont * 0.36);
    expect(remainingFont).toBeCloseTo(100); // 0.25 x size
  });

  it("automatically switches to REST (gray) once the event ends, at 12:15", () => {
    render(
      <TimeTimer
        day={dayWithMeetingAndGap()}
        settings={settings}
        now={new Date(2026, 7, 14, 12, 15)}
        isToday
        showDialNumbers={true}
      />
    );
    // No event title shown; remaining is the rest-gap duration up to 13:45.
    expect(screen.queryByText("일")).not.toBeInTheDocument();
    expect(screen.getByText(clock("30"))).toBeInTheDocument();
  });

  it("automatically switches back to the next event at 13:45", () => {
    render(
      <TimeTimer
        day={dayWithMeetingAndGap()}
        settings={settings}
        now={new Date(2026, 7, 14, 13, 45)}
        isToday
        showDialNumbers={true}
      />
    );
    expect(screen.getByText("오후 미팅")).toBeInTheDocument();
    expect(screen.getByText(clock("15"))).toBeInTheDocument();
  });

  it("TEST P: shows no LIVE TIMER message for a non-today date (empty dial stays)", () => {
    render(
      <TimeTimer
        day={dayWithMeetingAndGap()}
        settings={settings}
        now={new Date(2026, 7, 14, 10, 30)}
        isToday={false}
        showDialNumbers={true}
      />
    );
    expect(screen.queryByText("LIVE TIMER IS AVAILABLE FOR TODAY")).not.toBeInTheDocument();
    expect(screen.queryByText("일")).not.toBeInTheDocument();
    // An (empty) main dial is still rendered (the clock moved to the left
    // panel — see App.tsx — and is no longer part of TimeTimer itself).
    expect(document.querySelector(".time-timer__main-wrap svg")).toBeTruthy();
  });

  it("2h30m remaining renders one full small circle plus one half small circle (TEST 10)", () => {
    const day: DayData = {
      date: "2026-08-14",
      big3: ["", "", ""],
      smallThings: [],
      timetableSettings: null,
      events: [
        { id: "e1", title: "긴일정", start: "09:00", end: "11:30", color: "#5B9BD5", evaluation: null },
      ],
    };
    render(<TimeTimer day={day} settings={settings} now={new Date(2026, 7, 14, 9, 0)} isToday
        showDialNumbers={true}
      />);
    expect(screen.getByText(clock("30"))).toBeInTheDocument();
    // Two queued (red) 1H circles beyond the big 60-min circle, after the
    // gray one for the hour on the dial.
    const overflow = document.querySelectorAll(".time-timer__overflow .time-timer__small-hour:not(.time-timer__small-hour--used)");
    expect(overflow.length).toBe(2);
  });

  it("TEST G: the 1H circles sit in one centered row inside the dial — absolutely positioned, never shrinking the main dial", () => {
    // No events before the range's end -> the whole range is one REST block.
    // 07:00 -> now 07:00 means ~19h remaining, i.e. many overflow circles.
    const day: DayData = {
      date: "2026-08-14",
      big3: ["", "", ""],
      smallThings: [],
      timetableSettings: null,
      // A lone event at the range's end, since a day with none shows no 1H circles.
      events: [{ id: "e1", title: "일", start: "02:00", end: "02:00", color: "", evaluation: null }],
    };
    render(<TimeTimer day={day} settings={settings} now={new Date(2026, 7, 14, 7, 0)} isToday
        showDialNumbers={true}
      />);

    const dialArea = document.querySelector(".time-timer__dial-area") as HTMLElement;
    const mainWrap = dialArea.querySelector(".time-timer__main-wrap") as HTMLElement;
    const overflowWrap = dialArea.querySelector(".time-timer__overflow") as HTMLElement;
    expect(mainWrap).toBeTruthy();
    expect(overflowWrap).toBeTruthy();

    // The overflow group is absolutely positioned over the main dial's
    // corner (see TimeTimer.css), so it never takes a layout row of its
    // own and can never shrink the main dial's flex-allotted space,
    // regardless of how many small dials pile up.
    expect(getComputedStyle(overflowWrap).position).toBe("absolute");
    expect(getComputedStyle(mainWrap).flex).toContain("1");

    // No explicit width:100% here — only max-width as a ceiling. Setting
    // BOTH width and height to definite values makes the browser ignore
    // aspect-ratio when they conflict (per spec), which is exactly what
    // let this box stretch into a non-square rectangle whenever the panel
    // got wider (e.g. collapsing the left panel) — breaking the small-
    // timer overlay's percentage sizing, which assumes a square box.
    expect(getComputedStyle(mainWrap).width).not.toBe("100%");
    expect(getComputedStyle(mainWrap).maxWidth).toBe("100%");
    expect(getComputedStyle(mainWrap).aspectRatio).toBe("1 / 1");

    // One row, centered horizontally under the remaining time.
    const overflowStyle = getComputedStyle(overflowWrap);
    expect(overflowStyle.display).toBe("flex");
    expect(overflowStyle.left).toBe("50%");
    expect(overflowStyle.top).toBe("calc(50% + var(--one-h-y) * min(100cqw, 100cqh))");

    // A large number of small dials were actually produced (not silently
    // capped/dropped), proving the "many circles" case is real.
    const smallDials = overflowWrap.querySelectorAll(".time-timer__small-wrap");
    expect(smallDials.length).toBeGreaterThan(10);

    // Exact rendered pixel geometry (does the CSS truly keep them from
    // visually overlapping, does adaptive sizing look right, etc.) cannot
    // be verified in jsdom, which has no layout engine — MANUAL VISUAL
    // CHECK REQUIRED for the actual rendered result.
  });

  it("a 1H circle is sized off the drawn dial (7.68% of it), however many there are", () => {
    // No events before the range's end -> it's all REST. now=00:00, range end=02:00
    // (next day) -> exactly 120 minutes remaining: a full main dial (60)
    // plus exactly one queued small dial (60).
    const day: DayData = {
      date: "2026-08-14",
      big3: ["", "", ""],
      smallThings: [],
      timetableSettings: null,
      // A lone event at the range's end, since a day with none shows no 1H circles.
      events: [{ id: "e1", title: "일", start: "02:00", end: "02:00", color: "", evaluation: null }],
    };
    render(<TimeTimer day={day} settings={settings} now={new Date(2026, 7, 15, 0, 0)} isToday
        showDialNumbers={true}
      />);
    const smallWrap = document.querySelector(".time-timer__small-wrap") as HTMLElement;
    expect(smallWrap).toBeTruthy();
    expect(document.querySelectorAll(".time-timer__small-wrap").length).toBe(1);
    expect(getComputedStyle(smallWrap).width).toBe("calc(0.0768 * var(--one-h-scale, 1) * min(100cqw, 100cqh))");
    // One circle fits as is.
    expect((document.querySelector(".time-timer__overflow") as HTMLElement).style.getPropertyValue("--one-h-scale")).toBe("1");
  });

  it("an event's used-up hours and the hour on the dial are gray 1H circles, on the right, after the red ones still to come", () => {
    const day: DayData = {
      date: "2026-08-14",
      big3: ["", "", ""],
      smallThings: [],
      timetableSettings: null,
      // 4h event -> 4 1H circles.
      events: [{ id: "e1", title: "영업", start: "16:00", end: "20:00", color: "", evaluation: null }],
    };
    // 17:30: 2h30m left -> one circle per hour (4): 2 still queued, and
    // gray for the hour used up and the one on the dial.
    render(<TimeTimer day={day} settings={settings} now={new Date(2026, 7, 14, 17, 30)} isToday showDialNumbers={true} />);
    const circles = [...document.querySelectorAll(".time-timer__small-hour")];
    expect(circles.length).toBe(4);
    expect(circles.map((c) => c.classList.contains("time-timer__small-hour--used"))).toEqual([false, false, true, true]);
  });

  it("the 1H circle for the hour on the dial grays in clockwise along with the ring", () => {
    const day: DayData = {
      date: "2026-08-14",
      big3: ["", "", ""],
      smallThings: [],
      timetableSettings: null,
      events: [{ id: "e1", title: "영업", start: "16:00", end: "20:00", color: "", evaluation: null }],
    };
    // 17:45: 15 minutes left on the dial -> 45 of its 60 minutes gray.
    render(<TimeTimer day={day} settings={settings} now={new Date(2026, 7, 14, 17, 45)} isToday showDialNumbers={true} />);
    const circles = [...document.querySelectorAll<HTMLElement>(".time-timer__small-hour")];
    expect(circles[2].getAttribute("style")).toContain("conic-gradient(transparent 0 0deg, var(--color-gray-event) 0deg 270deg");
    expect(circles[3].getAttribute("style")).not.toContain("conic-gradient");
  });

  it("a 2h30m event's first (30-minute) hour is a half circle, on the right", () => {
    const day: DayData = {
      date: "2026-08-14",
      big3: ["", "", ""],
      smallThings: [],
      timetableSettings: null,
      events: [{ id: "e1", title: "작업실", start: "07:00", end: "09:30", color: "", evaluation: null }],
    };
    // 08:20: the 30-minute first hour is used up; 10 minutes left on the dial.
    render(<TimeTimer day={day} settings={settings} now={new Date(2026, 7, 14, 8, 20)} isToday showDialNumbers={true} />);
    const circles = [...document.querySelectorAll<HTMLElement>(".time-timer__small-hour")];
    expect(circles.length).toBe(3);
    expect(circles[2].getAttribute("style")).toContain("transparent 0 180deg, var(--color-gray-event) 180deg 360deg");
    expect(circles[1].getAttribute("style")).toContain("transparent 0 0deg, var(--color-gray-event) 0deg 300deg");
  });

  it("a 2-hour event 30 minutes in shows two 1H circles: red, then gray (on the dial) on the right", () => {
    const day: DayData = {
      date: "2026-08-14",
      big3: ["", "", ""],
      smallThings: [],
      timetableSettings: null,
      events: [{ id: "e1", title: "독서", start: "13:30", end: "15:30", color: "", evaluation: null }],
    };
    render(<TimeTimer day={day} settings={settings} now={new Date(2026, 7, 14, 14, 0)} isToday showDialNumbers={true} />);
    const circles = [...document.querySelectorAll(".time-timer__small-hour")];
    expect(circles.map((c) => c.classList.contains("time-timer__small-hour--used"))).toEqual([false, true]);
  });

  it("an event of an hour or less shows no 1H circles", () => {
    const day: DayData = {
      date: "2026-08-14",
      big3: ["", "", ""],
      smallThings: [],
      timetableSettings: null,
      events: [{ id: "e1", title: "일", start: "14:00", end: "15:00", color: "", evaluation: null }],
    };
    render(<TimeTimer day={day} settings={settings} now={new Date(2026, 7, 14, 14, 10)} isToday showDialNumbers={true} />);
    expect(document.querySelector(".time-timer__small-hour")).toBeNull();
  });

  it("a long 1H row shrinks to stay inside the ring's middle", () => {
    expect(oneHourRowScale(400, "43:58", 2)).toBe(1);
    const s = oneHourRowScale(400, "43:58", 6);
    expect(s).toBeLessThan(1);
    expect(oneHourRowScale(400, "43:58", 10)).toBeLessThan(s);
  });

  it("a queued full-hour block is a plain solid circle showing '1H' — no tick marks, minute numbers, or dial face at all", () => {
    const day: DayData = {
      date: "2026-08-14",
      big3: ["", "", ""],
      smallThings: [],
      timetableSettings: null,
      // A lone event at the range's end, since a day with none shows no 1H circles.
      events: [{ id: "e1", title: "일", start: "02:00", end: "02:00", color: "", evaluation: null }],
    };
    render(<TimeTimer day={day} settings={settings} now={new Date(2026, 7, 15, 0, 0)} isToday
        showDialNumbers={true}
      />);
    const small = document.querySelector(".time-timer__small-hour") as HTMLElement;
    expect(small).toBeTruthy();
    expect(small.textContent).toBe("");
    expect(getComputedStyle(small).borderRadius).toBe("50%");
    // No SVG/tick-mark machinery left over from the old TimerDial-based
    // rendering for this case.
    expect(document.querySelector(".time-timer__small-wrap svg")).toBeNull();
  });

  it("shows an empty dial with START YOUR DAY — and no 1H circles — on a day with no events", () => {
    const day: DayData = { date: "2026-08-14", big3: ["", "", ""], smallThings: [], timetableSettings: null, events: [] };
    render(<TimeTimer day={day} settings={settings} now={new Date(2026, 7, 14, 9, 0)} isToday showDialNumbers={true} />);
    expect(document.querySelector(".time-timer__main-wrap svg")?.textContent).toContain("START YOUR DAY");
    expect(document.querySelector(".time-timer__small-hour")).toBeNull();
  });

  it("shows no BIG mark during a REST block, even if a BIG event exists elsewhere today", () => {
    const day: DayData = {
      date: "2026-08-14",
      big3: ["", "", ""],
      smallThings: [],
      timetableSettings: null,
      events: [
        { id: "e1", title: "일", start: "13:00", end: "14:00", color: "#5B9BD5", evaluation: null, isBig: true },
      ],
    };
    // 10:00 is before e1 starts -> a REST gap, not the BIG event itself.
    render(<TimeTimer day={day} settings={settings} now={new Date(2026, 7, 14, 10, 0)} isToday
        showDialNumbers={true}
      />);
    expect(screen.queryByText("BIG")).toBeNull();
  });

  it("the main dial's red stays the same through each hour's last 10 minutes", () => {
    const day: DayData = {
      date: "2026-08-14",
      big3: ["", "", ""],
      smallThings: [],
      timetableSettings: null,
      // Ends 12:00 — so 10:50 and 11:50 are each 10 minutes before an hour runs out.
      events: [{ id: "e1", title: "일", start: "10:00", end: "12:00", color: "", evaluation: null }],
    };
    const mainFill = (h: number, m: number, s = 0) => {
      const { unmount } = render(
        <TimeTimer day={day} settings={settings} now={new Date(2026, 7, 14, h, m, s)} isToday
          showDialNumbers={true}
        />
      );
      const fill = Array.from(document.querySelectorAll(".time-timer__main-wrap svg > path, .time-timer__main-wrap svg > circle:not(.timer-dial__face)"))
        .map((el) => el.getAttribute("fill"))
        .find((f) => !["none"].includes(f ?? ""));
      const small = (document.querySelector(".time-timer__small-hour") as HTMLElement | null)?.style.background;
      unmount();
      return { fill, small };
    };
    for (const [h, m] of [[10, 40], [10, 50], [10, 55], [11, 59]]) {
      expect(mainFill(h, m).fill).toBe("var(--color-red)");
    }
  });

  it("the main and small dials always use the fixed Time Box red, never the event's own color", () => {
    const day: DayData = {
      date: "2026-08-14",
      big3: ["", "", ""],
      smallThings: [],
      timetableSettings: null,
      events: [
        {
          id: "e1",
          title: "긴일정",
          start: "10:00",
          end: "12:30",
          color: "#EAC9DD", // pastel pink — should NOT appear in the timer fill
          evaluation: null,
        },
      ],
    };
    render(<TimeTimer day={day} settings={settings} now={new Date(2026, 7, 14, 10, 0)} isToday
        showDialNumbers={true}
      />);
    const mainShapes = Array.from(
      document.querySelectorAll(".time-timer__main-wrap svg > path, .time-timer__main-wrap svg > circle:not(.timer-dial__face)")
    );
    // Skip "none" (the stroke outline) and the dial's own face
    // (.timer-dial__face) to find the actual event/REST fill.
    const mainFill = mainShapes.find(
      (el) => !["none"].includes(el.getAttribute("fill") ?? "")
    );
    expect(mainFill?.getAttribute("fill")).toBe("var(--color-red)");
    // The queued (red) 1H circles — the gray ones are hours used up.
    const smallShapes = Array.from(document.querySelectorAll(".time-timer__small-hour:not(.time-timer__small-hour--used)"));
    expect(smallShapes.length).toBeGreaterThan(0);
    smallShapes.forEach((el) =>
      expect((el as HTMLElement).style.background).toBe("var(--color-red)")
    );
  });

  it("REST periods stay gray (not the fixed event red)", () => {
    const day: DayData = {
      date: "2026-08-14",
      big3: ["", "", ""],
      smallThings: [],
      timetableSettings: null,
      events: [
        { id: "e1", title: "일", start: "10:00", end: "10:30", color: "#5B9BD5", evaluation: null },
        { id: "e2", title: "다음", start: "13:00", end: "14:00", color: "#5B9BD5", evaluation: null },
      ],
    };
    // 12:15 falls in the gap between e1 and e2 -> REST.
    render(<TimeTimer day={day} settings={settings} now={new Date(2026, 7, 14, 12, 15)} isToday
        showDialNumbers={true}
      />);
    expect(screen.getByText("REST")).toBeInTheDocument();
    const mainShapes = Array.from(
      document.querySelectorAll(".time-timer__main-wrap svg > path, .time-timer__main-wrap svg > circle:not(.timer-dial__face)")
    );
    // Skip "none" (the stroke outline) and the dial's own face
    // (.timer-dial__face) to find the actual event/REST fill.
    const mainFill = mainShapes.find(
      (el) => !["none"].includes(el.getAttribute("fill") ?? "")
    );
    expect(mainFill?.getAttribute("fill")).toBe("var(--color-gray-event)");
  });
});

describe("showDialNumbers — Time Box settings popup's 숫자 on/off toggle", () => {
  const day: DayData = {
    date: "2026-08-14",
    big3: ["", "", ""],
    smallThings: [],
    timetableSettings: null,
    events: [
      { id: "e1", title: "일", start: "10:00", end: "10:30", color: "#5B9BD5", evaluation: null },
    ],
  };

  it("shows the 0/5/10...55 minute numbers by default (showDialNumbers=true)", () => {
    render(
      <TimeTimer
        day={day}
        settings={settings}
        now={new Date(2026, 7, 14, 10, 15)}
        isToday
        showDialNumbers={true}
      />
    );
    const mainWrap = document.querySelector(".time-timer__main-wrap")!;
    const numberTexts = Array.from(mainWrap.querySelectorAll("text")).filter((t) =>
      /^\d+$/.test(t.textContent ?? "") &&
        !t.classList.contains("timer-dial__min-number") &&
        !t.classList.contains("timer-dial__gray-minutes")
    );
    expect(numberTexts.length).toBe(12); // 0,5,10...55
  });

  it("hides every minute number when showDialNumbers=false, without touching the event title/remaining-time text", () => {
    render(
      <TimeTimer
        day={day}
        settings={settings}
        now={new Date(2026, 7, 14, 10, 15)}
        isToday
        showDialNumbers={false}
      />
    );
    const mainWrap = document.querySelector(".time-timer__main-wrap")!;
    const numberTexts = Array.from(mainWrap.querySelectorAll("text")).filter((t) =>
      /^\d+$/.test(t.textContent ?? "") &&
        !t.classList.contains("timer-dial__min-number") &&
        !t.classList.contains("timer-dial__gray-minutes")
    );
    expect(numberTexts.length).toBe(0);
    expect(screen.getByText("일")).toBeInTheDocument(); // the event title, untouched
    expect(document.querySelector(".timer-dial__min-number")).toBeTruthy(); // the remaining time, untouched
  });

  it("drops the gray part's minutes — there are none any more", () => {
    render(<TimeTimer day={day} settings={settings} now={new Date(2026, 7, 14, 10, 15)} isToday showDialNumbers={false} />);
    expect(document.querySelector(".timer-dial__gray-minutes")).toBeNull();
  });

  it("keeps the same dial with the numbers on — they're just added small inside it", () => {
    const renderRadius = (showDialNumbers: boolean) => {
      const { unmount } = render(
        <TimeTimer
          day={day}
          settings={settings}
          now={new Date(2026, 7, 14, 10, 15)}
          isToday
          showDialNumbers={showDialNumbers}
        />
      );
      const mainWrap = document.querySelector(".time-timer__main-wrap")!;
      const r = Number(mainWrap.querySelector("circle.timer-dial__face")!.getAttribute("r"));
      unmount();
      return r;
    };
    const radiusWithNumbers = renderRadius(true);
    const radiusWithoutNumbers = renderRadius(false);
    expect(radiusWithNumbers).toBe(radiusWithoutNumbers);
  });

  it("draws no ticks at all once the numbers are hidden", () => {
    render(
      <TimeTimer
        day={day}
        settings={settings}
        now={new Date(2026, 7, 14, 10, 15)}
        isToday
        showDialNumbers={false}
      />
    );
    const mainWrap = document.querySelector(".time-timer__main-wrap")!;
    // With the numbers off (and 링 4등분 off, the default), no ticks at all.
    expect(mainWrap.querySelectorAll("line").length).toBe(0);
  });

  it("링 4등분 on: the ring itself is cut into four (gaps at 12/3/6/9 o'clock), no tick lines", () => {
    render(
      <TimeTimer
        day={day}
        settings={settings}
        now={new Date(2026, 7, 14, 10, 15)}
        isToday
        showDialNumbers={false}
        ringQuarters
      />
    );
    const mainWrap = document.querySelector(".time-timer__main-wrap")!;
    expect(mainWrap.querySelectorAll("line").length).toBe(0);
    expect(mainWrap.querySelectorAll("mask .timer-dial__quarter-gap").length).toBe(2);
    const face = mainWrap.querySelector("circle.timer-dial__face")!;
    expect(face.getAttribute("mask")).toMatch(/quarters/);
  });
});

describe("double-click center title to rename the active event", () => {
  function dayWithActiveEvent(): DayData {
    return {
      date: "2026-08-14",
      big3: ["", "", ""],
      smallThings: [],
      timetableSettings: null,
      events: [
        { id: "e1", title: "회의", start: "10:00", end: "11:00", color: "#5B9BD5", evaluation: null },
      ],
    };
  }

  function Harness({
    initialDay,
    now = new Date(2026, 7, 14, 10, 30),
  }: {
    initialDay: DayData;
    now?: Date;
  }) {
    const [day, setDay] = useState(initialDay);
    return (
      <TimeTimer
        day={day}
        settings={settings}
        now={now}
        isToday
        showDialNumbers={true}
        onDayChange={(updater) => setDay((prev) => updater(prev))}
      />
    );
  }

  it("does not show an edit input before the title is double-clicked", () => {
    render(<Harness initialDay={dayWithActiveEvent()} />);
    expect(screen.getByText("회의")).toBeInTheDocument();
    expect(document.querySelector(".time-timer__center-edit")).toBeNull();
  });

  it("double-clicking the center title opens an input pre-filled with the current title", () => {
    render(<Harness initialDay={dayWithActiveEvent()} />);
    fireEvent.doubleClick(screen.getByText("회의"));
    const input = document.querySelector(".time-timer__center-edit") as HTMLInputElement;
    expect(input).not.toBeNull();
    expect(input.value).toBe("회의");
  });

  it("typing a new title and pressing Enter commits it back into day.events", () => {
    render(<Harness initialDay={dayWithActiveEvent()} />);
    fireEvent.doubleClick(screen.getByText("회의"));
    const input = document.querySelector(".time-timer__center-edit") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "주간 회의" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(document.querySelector(".time-timer__center-edit")).toBeNull();
    expect(screen.getByText("주간 회의")).toBeInTheDocument();
  });

  it("typing a new title and blurring commits it back into day.events", () => {
    render(<Harness initialDay={dayWithActiveEvent()} />);
    fireEvent.doubleClick(screen.getByText("회의"));
    const input = document.querySelector(".time-timer__center-edit") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "수정된 제목" } });
    fireEvent.blur(input);
    expect(document.querySelector(".time-timer__center-edit")).toBeNull();
    expect(screen.getByText("수정된 제목")).toBeInTheDocument();
  });

  it("pressing Escape cancels the edit without persisting the change", () => {
    render(<Harness initialDay={dayWithActiveEvent()} />);
    fireEvent.doubleClick(screen.getByText("회의"));
    const input = document.querySelector(".time-timer__center-edit") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "취소될 제목" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(document.querySelector(".time-timer__center-edit")).toBeNull();
    expect(screen.getByText("회의")).toBeInTheDocument();
    expect(screen.queryByText("취소될 제목")).toBeNull();
  });

  it("does not allow renaming when there is no active event (REST/none) block", () => {
    const day: DayData = {
      date: "2026-08-14",
      big3: ["", "", ""],
      smallThings: [],
      timetableSettings: null,
      events: [],
    };
    render(<Harness initialDay={day} now={new Date(2026, 7, 14, 10, 30)} />);
    const mainWrap = document.querySelector(".time-timer__main-wrap")!;
    fireEvent.doubleClick(mainWrap);
    expect(document.querySelector(".time-timer__center-edit")).toBeNull();
  });
});


describe("초 ON — the countdown with seconds", () => {
  it("shows the minutes with the seconds on their own line below, no colon", () => {
    render(
      <TimeTimer
        day={dayWithMeetingAndGap()}
        settings={settings}
        now={new Date(2026, 7, 14, 10, 30, 0)}
        isToday
        showDialNumbers={true}
        showSeconds
      />
    );
    // 1h45m left: one 1H circle, and 45 / 0 on the dial.
    const minutes = screen.getByText(clock("45"));
    const seconds = document.querySelector(".timer-dial__sec-number")!;
    expect(seconds.textContent).toBe("0");
    expect(Number(seconds.getAttribute("y"))).toBeGreaterThan(Number(minutes.getAttribute("y")));
  });
});

describe("past day: 시간을 많이 쓴 일", () => {
  const pastDay: DayData = {
    date: "2026-08-13",
    big3: ["", "", ""],
    smallThings: [],
    timetableSettings: null,
    events: [
      { id: "a", title: "쇼핑", start: "09:00", end: "12:30", color: "", evaluation: null },
      { id: "b", title: "독서", start: "20:00", end: "22:00", color: "", evaluation: null, isBig: true },
      { id: "c", title: "독서", start: "13:00", end: "14:00", color: "", evaluation: null, isBig: true },
      { id: "d", title: "점심", start: "12:30", end: "13:00", color: "", evaluation: null },
      { id: "e", title: "강의 듣기", start: "16:00", end: "18:00", color: "", evaluation: null },
      { id: "x", title: "잠", start: "00:00", end: "06:00", color: "", evaluation: null, excluded: true },
    ],
  };
  const renderTimer = (d: DayData, isPast: boolean) =>
    render(
      <TimeTimer
        day={d}
        settings={settings}
        now={new Date(2026, 7, 14, 10, 30)}
        isToday={false}
        isPast={isPast}
        showDialNumbers={true}
      />
    );
  const rows = () =>
    [...document.querySelectorAll(".past-top__main")].map((row) =>
      [...row.children].map((c) => c.textContent).join("|")
    );

  it("ranks the top 3 by time, summing same-titled events and skipping excluded ones", () => {
    renderTimer(pastDay, true);
    expect(screen.getByText("Top 3")).toBeInTheDocument();
    expect(rows()).toEqual(["01|쇼핑|3시간 30분", "02|독서|3시간", "03|강의 듣기|2시간"]);
    // Ranks are all gray; only BIG items' titles are red.
    expect([...document.querySelectorAll(".past-top__title--big")].map((t) => t.textContent)).toEqual(["독서"]);
  });

  it("always shows three rows, leaving ranks with nothing in them blank", () => {
    renderTimer({ ...pastDay, events: [pastDay.events[3]] }, true);
    expect(rows()).toEqual(["01|점심|30분", "02|\u00a0|", "03|\u00a0|"]);
    cleanup();
    renderTimer({ ...pastDay, events: [] }, true);
    expect(rows()).toEqual(["01|\u00a0|", "02|\u00a0|", "03|\u00a0|"]);
  });

  it("is only shown for a past day", () => {
    renderTimer(pastDay, false);
    expect(document.querySelector(".past-top")).toBeNull();
  });
});

describe("초 ON — under 10 minutes", () => {
  it("drops the leading zeros (9, not 09; 5, not 05)", () => {
    render(
      <TimeTimer
        day={dayWithMeetingAndGap()}
        settings={settings}
        now={new Date(2026, 7, 14, 12, 5, 55)}
        isToday
        showDialNumbers={true}
        showSeconds
      />
    );
    // 9m5s left.
    expect(document.querySelector(".timer-dial__min-number")!.textContent).toBe("9");
    expect(document.querySelector(".timer-dial__sec-number")!.textContent).toBe("5");
  });

  it("the ring's middle is white by default, the panel's gray with ringWhite off", () => {
    const hole = (ringWhite: boolean) => {
      const { unmount } = render(
        <TimeTimer
          day={dayWithMeetingAndGap()}
          settings={settings}
          now={new Date(2026, 7, 14, 10, 30)}
          isToday
          showDialNumbers={true}
          ringWhite={ringWhite}
        />
      );
      const fill = document.querySelector(".timer-dial__ring-hole")!.getAttribute("fill");
      unmount();
      return fill;
    };
    expect(hole(true)).toBe("var(--color-bg)");
    expect(hole(false)).toBe("var(--color-panel-bg)");
  });
});
