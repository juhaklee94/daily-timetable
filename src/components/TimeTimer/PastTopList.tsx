import type { DayData, TimetableSettings } from "../../types";
import { topTimeSpent } from "../../utils/events";
import { formatMinutesDuration } from "../../utils/time";

/** A finished day's three biggest time users, ranked 01–03 (most first), BIG
 * items' titles in red. */
export function PastTopList({ day, settings }: { day: DayData; settings: TimetableSettings }) {
  const top = topTimeSpent(day.events, settings);
  return (
    <div className="past-top">
      <div className="past-top__heading">Top 3</div>
      <ol className="past-top__list">
        {/* Always three rows; a rank with nothing in it stays blank (the
         * non-breaking space keeps the empty row at full height). */}
        {[0, 1, 2].map((i) => {
          const t = top[i];
          return (
            <li key={i} className="past-top__item">
              <div className="past-top__main">
                <span className="past-top__rank">{String(i + 1).padStart(2, "0")}</span>
                <span className={"past-top__title" + (t?.isBig ? " past-top__title--big" : "")}>{t?.title ?? "\u00a0"}</span>
                <span className="past-top__time">{t ? formatMinutesDuration(t.minutes) : ""}</span>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
