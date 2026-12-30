/** Minimal hex <-> HSL conversion, just enough to scale a base color's
 * vividness up/down while keeping its hue fixed. */
import { DEFAULT_INTENSITY, PRESET_COLORS, TUNABLE_COLOR_NAMES } from "../types";

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const toHex = (n: number) => clamp(n).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

/**
 * Blends a hex color toward white by `ratio` (0 = unchanged, 1 = pure
 * white) — plain RGB interpolation, no hue/saturation math needed. Used
 * to derive Panel B's own (lighter) background from the same gray the
 * Time Box's elapsed-time overlay uses, WITHOUT changing that shared
 * --color-gray-event value itself (the Time Box's REST fill and elapsed
 * mask are untouched).
 */
export function mixWithWhite(hex: string, ratio: number): string {
  const [r, g, b] = hexToRgb(hex);
  const t = Math.max(0, Math.min(1, ratio));
  return rgbToHex(r + (255 - r) * t, g + (255 - g) * t, b + (255 - b) * t);
}

export function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const [r0, g0, b0] = hexToRgb(hex);
  const r = r0 / 255;
  const g = g0 / 255;
  const b = b0 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: l * 100 };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  switch (max) {
    case r:
      h = (g - b) / d + (g < b ? 6 : 0);
      break;
    case g:
      h = (b - r) / d + 2;
      break;
    default:
      h = (r - g) / d + 4;
  }
  h *= 60;
  return { h, s: s * 100, l: l * 100 };
}

export function hslToHex(h: number, s: number, l: number): string {
  const sN = Math.max(0, Math.min(100, s)) / 100;
  const lN = Math.max(0, Math.min(100, l)) / 100;
  if (sN === 0) {
    const v = lN * 255;
    return rgbToHex(v, v, v);
  }
  const q = lN < 0.5 ? lN * (1 + sN) : lN + sN - lN * sN;
  const p = 2 * lN - q;
  const hue2rgb = (t0: number) => {
    let t = t0;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const hN = (((h % 360) + 360) % 360) / 360;
  const r = hue2rgb(hN + 1 / 3) * 255;
  const g = hue2rgb(hN) * 255;
  const b = hue2rgb(hN - 1 / 3) * 255;
  return rgbToHex(r, g, b);
}

/** Default intensity — reproduces the base color exactly. */
export { DEFAULT_INTENSITY };

/**
 * Scales a base color's vividness on a 0-100 slider, always reproducing
 * the base color exactly at 50 (today's look). 0 fades it toward a very
 * light, mostly-white tint; 100 pushes it toward a fully saturated,
 * vivid version of the same hue — the hue itself never changes.
 */
export function applyIntensity(baseHex: string, intensity: number): string {
  if (!baseHex) return baseHex;
  const { h, s, l } = hexToHsl(baseHex);
  const clamped = Math.max(0, Math.min(100, intensity));
  if (clamped === DEFAULT_INTENSITY) return baseHex.toUpperCase();

  // Endpoints derived from the base color itself, so 50 always lands
  // exactly on it regardless of which base color this is.
  const light = { s: s * 0.25, l: Math.min(97, l + (100 - l) * 0.75) };
  const vivid = { s: Math.min(100, s * 1.9 + 15), l: Math.max(30, l - (l - 30) * 0.55) };

  let outS: number;
  let outL: number;
  if (clamped <= DEFAULT_INTENSITY) {
    const t = clamped / DEFAULT_INTENSITY;
    outS = light.s + (s - light.s) * t;
    outL = light.l + (l - light.l) * t;
  } else {
    const t = (clamped - DEFAULT_INTENSITY) / (100 - DEFAULT_INTENSITY);
    outS = s + (vivid.s - s) * t;
    outL = l + (vivid.l - l) * t;
  }
  return hslToHex(h, outS, outL);
}

/** The Time Box's own displayed color for an event's base hex — the 6
 * tunable pastels get scaled by the current intensity slider; white/gray
 * (and the "no color chosen yet" empty string) are neutral and stay
 * untouched. Shared between the Time Box grid, the EventEditor swatches,
 * and the timer panel's next-event preview, so they all agree. */
export function displayColor(baseColor: string, intensity: number): string {
  if (!baseColor) return baseColor;
  const preset = PRESET_COLORS.find((c) => c.value.toUpperCase() === baseColor.toUpperCase());
  if (!preset || !TUNABLE_COLOR_NAMES.includes(preset.name)) return baseColor;
  return applyIntensity(baseColor, intensity);
}
