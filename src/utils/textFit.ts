/** Rough rendered-width estimate for a string at a given font size — good
 * enough to decide whether it needs to shrink to fit inside the dial.
 * Hangul/CJK characters render close to full-width (~1em); Latin letters,
 * digits, and punctuation are narrower; spaces narrower still. */
export function estimateTextWidth(text: string, fontSize: number): number {
  let width = 0;
  for (const ch of text) {
    if (ch === " ") width += fontSize * 0.3;
    else if (ch.charCodeAt(0) >= 0x1100) width += fontSize * 1.0;
    else width += fontSize * 0.6;
  }
  return width;
}

/** Center-text font size that fits within the dial: starts from the
 * requested/default size and shrinks (down to a small floor) if the
 * estimated text width would otherwise overflow the circle. */
export function fitCenterTextSize(text: string, size: number, requested?: number): number {
  const base = requested ?? size * 0.16 * 0.8; // max size reduced to 80% per latest request
  const maxWidth = size * 0.82;
  const estWidth = estimateTextWidth(text, base);
  if (estWidth <= maxWidth || estWidth === 0) return base;
  return Math.max(base * (maxWidth / estWidth), size * 0.035);
}
