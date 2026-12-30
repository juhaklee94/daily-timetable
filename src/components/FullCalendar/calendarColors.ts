import { PRESET_COLORS } from "../../types";

/** macOS Calendar-style colors the Full Calendar shows in place of each
 * stored pastel preset (stored DateEvent colors stay the pastel hex values
 * shared with the Time Box; only what the calendar draws changes). */
const CALENDAR_COLORS: Record<string, string> = {
  pink: "#FF2968",
  yellow: "#FFCC00",
  mint: "#63DA38",
  blue: "#1BADF8",
  lavender: "#CC73E1",
  taupe: "#A2845E",
  gray: "#8E8E93",
};

export function calendarColor(storedColor: string): string {
  const preset = PRESET_COLORS.find((c) => c.value.toUpperCase() === storedColor.toUpperCase());
  return (preset && CALENDAR_COLORS[preset.name]) || storedColor;
}
