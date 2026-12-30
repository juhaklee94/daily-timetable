import { describe, it, expect } from "vitest";
import { estimateTextWidth, fitCenterTextSize } from "../utils/textFit";

describe("estimateTextWidth", () => {
  it("treats Hangul characters as roughly full-width", () => {
    expect(estimateTextWidth("일", 20)).toBeCloseTo(20, 5);
    expect(estimateTextWidth("일정", 20)).toBeCloseTo(40, 5);
  });

  it("treats spaces as narrower than letters", () => {
    const withSpace = estimateTextWidth("a a", 20);
    const noSpace = estimateTextWidth("aa", 20);
    expect(withSpace).toBeLessThan(noSpace + 20); // space contributes less than a full char
  });
});

describe("fitCenterTextSize", () => {
  it("keeps the default (80%-reduced max) size for short text that already fits", () => {
    const size = 400;
    const fitted = fitCenterTextSize("일", size);
    expect(fitted).toBe(size * 0.16 * 0.8);
  });

  it("shrinks long text so it stays within the dial", () => {
    const size = 400;
    const base = size * 0.16 * 0.8;
    const longTitle = "사업계획서 작성하기"; // long enough to overflow at the default size
    const fitted = fitCenterTextSize(longTitle, size);
    expect(fitted).toBeLessThan(base);
    // Shrunk enough that the estimated width now fits inside the dial.
    expect(estimateTextWidth(longTitle, fitted)).toBeLessThanOrEqual(size * 0.82 + 0.01);
  });

  it("never shrinks below the floor even for extremely long text", () => {
    const size = 400;
    const veryLong = "가".repeat(50);
    const fitted = fitCenterTextSize(veryLong, size);
    expect(fitted).toBeGreaterThanOrEqual(size * 0.035);
  });

  it("respects an explicit requested size as the starting point", () => {
    const size = 200;
    const fitted = fitCenterTextSize("일", size, 50);
    expect(fitted).toBe(50);
  });
});
