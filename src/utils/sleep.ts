/** One night's sleep, in minutes from the wake-up day's midnight: `bed`
 * is negative when it was before midnight (the evening before). */
export interface SleepSpan {
  bed: number;
  wake: number;
}

/** "6.5" (or "7") — hours, to one decimal place. */
export function sleepHours(minutes: number): string {
  return String(Math.round(minutes / 6) / 10);
}

/** "8AM", "11PM", "7:30AM" — a time of day (minutes from midnight, wrapping
 * past 1440) on a 12-hour clock, minutes only when there are any. */
export function ampmOf(minutes: number): string {
  const day = ((minutes % 1440) + 1440) % 1440;
  const h = Math.floor(day / 60);
  const m = day % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "AM" : "PM"}`;
}
