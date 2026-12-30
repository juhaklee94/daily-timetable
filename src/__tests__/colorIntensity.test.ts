import { describe, it, expect } from "vitest";
import { hexToHsl, hslToHex, applyIntensity, DEFAULT_INTENSITY } from "../utils/colorIntensity";

describe("hexToHsl / hslToHex round-trip", () => {
  it("round-trips a color through hex -> hsl -> hex", () => {
    const { h, s, l } = hexToHsl("#EAC9DD");
    expect(hslToHex(h, s, l)).toBe("#EAC9DD");
  });

  it("handles pure gray (no hue) without dividing by zero", () => {
    expect(hexToHsl("#B0B0B0").s).toBe(0);
    expect(hslToHex(0, 0, 50)).toBe("#808080");
  });
});

describe("applyIntensity", () => {
  it("50 (the default) always reproduces the base color exactly", () => {
    expect(applyIntensity("#EAC9DD", DEFAULT_INTENSITY)).toBe("#EAC9DD");
    expect(applyIntensity("#F45C5C", 50)).toBe("#F45C5C");
  });

  it("0 fades the color toward a much lighter, less saturated version", () => {
    const base = hexToHsl("#EAC9DD");
    const faded = hexToHsl(applyIntensity("#EAC9DD", 0));
    expect(faded.l).toBeGreaterThan(base.l);
    expect(faded.s).toBeLessThan(base.s);
  });

  it("100 pushes the color toward a more vivid, saturated version", () => {
    const base = hexToHsl("#EAC9DD");
    const vivid = hexToHsl(applyIntensity("#EAC9DD", 100));
    expect(vivid.s).toBeGreaterThan(base.s);
    expect(vivid.l).toBeLessThan(base.l);
  });

  it("is monotonic between 0 and 100 (lightness decreases as intensity rises)", () => {
    const l0 = hexToHsl(applyIntensity("#C0DEEF", 0)).l;
    const l50 = hexToHsl(applyIntensity("#C0DEEF", 50)).l;
    const l100 = hexToHsl(applyIntensity("#C0DEEF", 100)).l;
    expect(l0).toBeGreaterThan(l50);
    expect(l50).toBeGreaterThan(l100);
  });

  it("clamps out-of-range intensities", () => {
    expect(applyIntensity("#EAC9DD", -20)).toBe(applyIntensity("#EAC9DD", 0));
    expect(applyIntensity("#EAC9DD", 250)).toBe(applyIntensity("#EAC9DD", 100));
  });

  it("passes through a falsy/empty base color untouched", () => {
    expect(applyIntensity("", 80)).toBe("");
  });
});
