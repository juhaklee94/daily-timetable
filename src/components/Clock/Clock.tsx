import type { TimetableSettings } from "../../types";
import "./Clock.css";

interface Props {
  now: Date;
  settings: TimetableSettings;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function Clock({ now }: Props) {
  return (
    <div className="clock-box">
      <span className="clock-box__time">
        {pad(now.getHours())}:{pad(now.getMinutes())}
      </span>
    </div>
  );
}
