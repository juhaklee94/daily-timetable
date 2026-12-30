import { dataStore } from "./storage";
import { dateToISO, getExtendedRange } from "./time";

/** The date that counts as "today" right now. Usually the calendar date —
 * but while yesterday's schedule still runs past midnight (its end time,
 * e.g. 02:00, hasn't come yet), yesterday is still today: its timer keeps
 * running instead of the day turning into a finished one. */
export function logicalTodayISO(now: Date = new Date()): string {
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yISO = dateToISO(yesterday);
  const settings = dataStore.getDay(yISO).timetableSettings ?? dataStore.getGlobalSettings().defaultTimetableSettings;
  const range = getExtendedRange(settings);
  const clock = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  if (range.end > 1440 && clock < range.end - 1440) return yISO;
  return dateToISO(now);
}
