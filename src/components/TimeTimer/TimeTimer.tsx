import { useEffect, useRef, useState } from "react";
import type { DayData, TimetableSettings } from "../../types";
import { detectActiveBlock, computeTimerCircles } from "../../utils/timer";
import {
  getExtendedRange,
  nowExtendedMinutes,
} from "../../utils/time";
import { TimerDial, oneHourRowOffset, oneHourRowScale } from "./TimerDial";
import { PastTopList } from "./PastTopList";
import { saveWithBigGroup } from "../../utils/events";
import "./TimeTimer.css";

interface Props {
  /** The big countdown with seconds ("40:02") instead of whole minutes. */
  showSeconds?: boolean;
  /** The ring's middle white (default) or see-through. */
  ringWhite?: boolean;
  /** With the numbers off, the ring's 12/3/6/9 o'clock ticks (default off). */
  ringQuarters?: boolean;
  /** Called with day.events right before a title rename is applied, so
   * the rename can be undone (see useUndoHistory). Optional. */
  onPushUndo?: (eventsBefore: DayData["events"]) => void;
  day: DayData;
  settings: TimetableSettings;
  now: Date;
  isToday: boolean;
  /** A day before today — shows that day's top 3 time users (see
   * PastTopList) instead of the (empty) countdown. Optional. */
  isPast?: boolean;
  /** Time Box settings popup toggle ("숫자 on/off") — whether the main
   * dial shows its 0/5/10.../55 minute numbers. Default true. */
  showDialNumbers: boolean;
  /** Lets double-clicking the center title (see below) rename the
   * currently active event. Optional — when omitted, the double-click
   * feature is simply inert, so existing callers/tests that don't care
   * about renaming don't need to pass anything new. */
  onDayChange?: (updater: (prev: DayData) => DayData) => void;
}

// Logical SVG viewBox units — actual on-screen size is controlled entirely
// by CSS on the wrapper divs (see TimeTimer.css), so the dial always scales
// to fill whatever space the B panel's layout gives it.
const BIG_VIEWBOX = 400;

/** 70 → "1시간 10분", 120 → "2시간", 45 → "45분". */
function formatHoursMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h}시간` : "", m || !h ? `${m}분` : ""].filter(Boolean).join(" ");
}


export function TimeTimer({ showSeconds = false, ringWhite = true, ringQuarters = false, onPushUndo, day, settings, now, isToday, isPast = false, showDialNumbers, onDayChange }: Props) {
  // Draft text while renaming the active event via double-click on the
  // center title — null means "not currently editing". Committed on
  // Enter/blur, discarded on Escape. See renameEditableEventId below for
  // which event (if any) a commit would actually apply to.
  const [editingTitle, setEditingTitle] = useState<string | null>(null);
  const isEditingTitle = editingTitle !== null;
  // The title as it was when editing began — its fitted font size is kept
  // for the whole edit, so the text doesn't resize while typing.
  const [editSizeText, setEditSizeText] = useState("");
  const editInputRef = useRef<HTMLInputElement>(null);

  // Editing starts with the whole title selected.
  useEffect(() => {
    if (isEditingTitle) {
      editInputRef.current?.focus();
      editInputRef.current?.select();
    }
  }, [isEditingTitle]);

  const range = getExtendedRange(settings);
  const nowExt = nowExtendedMinutes(range.start, now);
  const active = isToday
    ? detectActiveBlock(day, settings, nowExt)
    : { kind: "none" as const, title: "", color: "", remainingMinutes: 0, totalMinutes: 0 };
  const remainingMinutes = active.remainingMinutes;
  const totalMinutes = active.totalMinutes;
  const circles = computeTimerCircles(remainingMinutes);
  // An event over an hour gets one 1H circle per hour (a 2-hour event:
  // two): the hours already used up are gray, filling in from the right,
  // and the one now on the dial grays in with the ring, after the red
  // ones still to come. (Not for REST — a long gap would
  // fill the row with gray.)
  const totalHours =
    active.kind === "event" && totalMinutes > 60 ? Math.ceil(totalMinutes / 60 - 1e-9) : 0;
  const usedHours = Math.max(0, totalHours - circles.smallFractions.length);
  const hourCount = usedHours + circles.smallFractions.length;
  // The event's first hour is the short one when it isn't whole hours
  // (2h30m: 30 minutes) — that circle (the rightmost) is only that much
  // of a circle, the rest left empty.
  const firstHourFraction = (totalMinutes % 60) / 60 || 1;
  const smallHourBackground = (i: number) => {
    const current = hourCount - usedHours;
    if (i < current) return fillColor;
    const emptyEnd = i === hourCount - 1 ? (1 - firstHourFraction) * 360 : 0;
    // The hour now on the dial grays in clockwise from the top along with
    // the ring; earlier ones are all gray.
    const grayEnd = i === current ? (1 - circles.bigFraction) * 360 : 360;
    if (emptyEnd === 0 && grayEnd === 360) return "var(--color-gray-event)";
    return `conic-gradient(transparent 0 ${emptyEnd}deg, var(--color-gray-event) ${emptyEnd}deg ${grayEnd}deg, ${fillColor} ${grayEnd}deg)`;
  };
  const hasBlock = isToday && active.kind !== "none";
  // The running event's 글자색, on the center title.
  const activeEvent = hasBlock && active.kind === "event" ? day.events.find((e) => e.id === active.id) : undefined;
  const activeTextColor = activeEvent?.textColor;
  // The big time: what's left on the main dial, in minutes ("52") —
  // whole hours beyond it are the 1H circles, so they aren't repeated
  // here.
  const dialSeconds = Math.max(
    0,
    Math.round((remainingMinutes - circles.smallFractions.length * 60) * 60)
  );
  // Whole minutes, rounded up (so it reads 1 until the very end) — or,
  // with seconds on, "MM:SS".
  const dialClock = showSeconds
    ? // No leading zeros ("9" / "5", not "09" / "05").
      `${Math.floor(dialSeconds / 60)}:${dialSeconds % 60}`
    : String(Math.ceil(dialSeconds / 60));
  // An active EVENT always fills with the fixed Time Box red (never the
  // event's own color); REST periods stay their own distinct gray, same
  // as before.
  const fillColor = !hasBlock
    ? "var(--color-line-faint)"
    : active.kind === "rest"
      ? "var(--color-gray-event)"
      : "var(--color-red)";
  // Only a genuine EVENT block (never REST or "none" — neither has a
  // real id in day.events) can be renamed via double-click, and only once a way to
  // persist the change was actually given.
  const renameableEventId =
    onDayChange && hasBlock && active.kind === "event" ? active.id : undefined;

  const startTitleEdit = () => {
    if (renameableEventId === undefined) return;
    setEditingTitle(active.title);
    setEditSizeText(active.title);
  };
  const commitTitleEdit = () => {
    if (editingTitle !== null && renameableEventId !== undefined && onDayChange) {
      const nextTitle = editingTitle;
      if (nextTitle !== active.title) onPushUndo?.(day.events);
      onDayChange((prev) => ({
        ...prev,
        // Same BIG-group rules as saving in the Time Box's editor.
        events: (() => {
          const previous = prev.events.find((e) => e.id === renameableEventId);
          return previous ? saveWithBigGroup(prev.events, { ...previous, title: nextTitle }, previous) : prev.events;
        })(),
      }));
    }
    setEditingTitle(null);
  };
  const cancelTitleEdit = () => setEditingTitle(null);

  const noEvents = !isPast && day.events.length === 0;

  return (
    <div className="time-timer">
      <div className="time-timer__dial-area">
        {isPast && <PastTopList day={day} settings={settings} />}
        {/* Main dial gets the sole flex-grow share of this column, so its
         * size is a direct flex-distributed value (never a percentage
         * resolved against an ambiguous parent height) — this is what
         * previously made the overflow row's own sizing unreliable. The
         * overflow row sits below as a fixed-height flex sibling and can
         * never overlap or shrink the main dial. */}
        {!isPast && (
        <div className="time-timer__main-wrap">
          {/* A day with no events at all (not a past one): an empty dial
           * with just this in the middle, and no 1H circles. */}
          {noEvents ? (
            <TimerDial size={BIG_VIEWBOX} fraction={0} color={fillColor} showLabels={showDialNumbers} centerText="START YOUR DAY" centerTitle ringWhite={ringWhite} ringQuarters={ringQuarters} />
          ) : (
            <TimerDial
              size={BIG_VIEWBOX}
              ringWhite={ringWhite}
              ringQuarters={ringQuarters}
              fraction={hasBlock ? circles.bigFraction : 0}
              color={fillColor}
              showLabels={showDialNumbers}
              // Blanked out while editing so the SVG title and the input
              // overlay below never render on top of each other.
              centerText={hasBlock && !isEditingTitle ? active.title : ""}
              centerTextColor={activeTextColor}
              subLabel={hasBlock ? dialClock : undefined}
              onCenterDoubleClick={renameableEventId !== undefined ? startTitleEdit : undefined}
              centerEdit={
                isEditingTitle
                  ? {
                      sizeText: editSizeText,
                      node: (
                        <input
                          ref={editInputRef}
                          className="time-timer__center-edit"
                          style={activeTextColor ? { color: activeTextColor } : undefined}
                          value={editingTitle ?? ""}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          onBlur={commitTitleEdit}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              commitTitleEdit();
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              cancelTitleEdit();
                            }
                          }}
                        />
                      ),
                    }
                  : undefined
              }
            />
          )}


          {hasBlock && !noEvents && hourCount > 0 && (
            <div
              className="time-timer__overflow"
              style={
                {
                  "--one-h-y": oneHourRowOffset(BIG_VIEWBOX, dialClock),
                  "--one-h-scale": oneHourRowScale(BIG_VIEWBOX, dialClock, hourCount),
                } as React.CSSProperties
              }
            >
              {Array.from({ length: hourCount }, (_, i) => (
                <div className="time-timer__small-wrap" key={i}>
                  {/* A queued full-hour block is always exactly 1 hour
                   * (see computeTimerCircles's Array(...).fill(1)) — so
                   * rather than a full tick-marked TimerDial, this is
                   * just a plain solid circle (no text), per the latest
                   * design request. */}
                  <div
                    className={"time-timer__small-hour" + (i >= hourCount - usedHours ? " time-timer__small-hour--used" : "")}
                    style={{ background: smallHourBackground(i) }}
                  />
                </div>
              ))}
              {/* Hovering the row: the whole time left ("1시간 10분"). */}
              <span className="time-timer__overflow-tip">{formatHoursMinutes(Math.ceil(remainingMinutes))}</span>
            </div>
          )}
        </div>
        )}
      </div>
    </div>
  );
}
