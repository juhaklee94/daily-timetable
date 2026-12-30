import { useId, type ReactNode } from "react";
import { estimateTextWidth, fitCenterTextSize } from "../../utils/textFit";

interface Props {
  size: number;
  fraction: number; // 0..1 portion filled, counterclockwise from top
  color: string;
  showTicks?: boolean;
  showLabels?: boolean;
  centerText?: string;
  centerTextSize?: number;
  /** The center title's color (the event's 글자색); unset = ink. */
  centerTextColor?: string;
  /** Small gray caption shown below the center title (e.g. "37분 남음"). */
  subLabel?: string;
  /** Double-clicking the center title text itself (not the rest of the
   * dial) fires this — see TimeTimer.tsx's rename-the-active-event
   * feature. Only meaningful while centerText is actually shown. */
  onCenterDoubleClick?: () => void;
  /** An editor (an input) laid right over the center title, in the same
   * place and at the same font size — so editing the title looks like
   * typing into the text itself. `sizeText` is the text whose fitted size
   * is used (the title as it was when editing began), so the size holds
   * still while typing. */
  centerEdit?: { node: ReactNode; sizeText: string };
  /** The center title right at the dial's center, without the usual drop
   * (see textDrop). */
  centerTitle?: boolean;
  /** The ring's middle: white (default), or the panel's own gray so it
   * reads as see-through. */
  ringWhite?: boolean;
  /** With the numbers off (showLabels false), still draw the 12/3/6/9
   * o'clock ticks. */
  ringQuarters?: boolean;
}

function polar(cx: number, cy: number, r: number, fraction: number) {
  const angleDeg = -fraction * 360; // negative => counterclockwise from top
  const angleRad = (Math.PI / 180) * angleDeg;
  return { x: cx + r * Math.sin(angleRad), y: cy - r * Math.cos(angleRad) };
}

function piePath(cx: number, cy: number, r: number, fraction: number): string | null {
  if (fraction <= 0.0005) return null;
  const f = Math.min(fraction, 0.9999);
  const start = { x: cx, y: cy - r };
  const end = polar(cx, cy, r, f);
  const largeArc = f > 0.5 ? 1 : 0;
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y} Z`;
}

const CONTENT_SCALE = 1.2;
const RING_INNER = 0.75;
/** 링 4등분's gaps' width, as a fraction of the dial box. */
const QUARTER_GAP = 0.0084;
// The countdown (minutes and seconds) nudged down this much of the dial
// box, before the zoom: ~4px on a ~490px dial.
const COUNTDOWN_NUDGE = 0.0068;
// The seconds drawn this much lower still (of the dial box, before the
// zoom: ~4px on a ~490px dial) — the 1H row keeps its place.
const SECONDS_NUDGE = 0.008;

// The countdown ("52", or "40:02" with its seconds on a line of their
// own): the minutes' font, and the seconds' font and middle. Before the
// CONTENT_SCALE zoom.
function countdownLayout(size: number, clock: string) {
  const cy = size / 2;
  const bigY = cy - size * 0.056 + size * 0.0364;
  const font = fitCenterTextSize(clock, size, size * (clock.includes(":") ? 0.19 : 0.25));
  // The seconds sit midway between the minutes' digits and where the 1H
  // row's top used to be (+0.125).
  const secFont = size * 0.05;
  const secY = (bigY + font * 0.36 + cy + size * 0.125) / 2;
  // The digits run ~0.36em either side of their middle.
  const bottom = (clock.includes(":") ? secY + secFont * 0.36 : bigY + font * 0.36) + size * COUNTDOWN_NUDGE;
  return { font, secFont, secY, bottom };
}

/** Where the 1H row's middle goes (TimeTimer.css .time-timer__overflow),
 * as a fraction of the dial box below its center: midway between the
 * countdown's last line and the ring hole's bottom edge, so the space
 * above and below the row match. */
/** The dial's radius: nearly the whole box, save a sliver so the outline
 * stroke never touches its edge. The same with the numbers on or off —
 * on, they're drawn small inside the ring. */
const dialRadius = (size: number) => size / 2 - size * 0.01;

export function oneHourRowOffset(size: number, clock: string): number {
  const cy = size / 2;
  const r = dialRadius(size);
  const pivotY = cy - size * 0.019;
  const bottom = pivotY + (countdownLayout(size, clock).bottom - pivotY) * CONTENT_SCALE;
  return ((bottom + cy + r * RING_INNER) / 2 - cy) / size;
}

/** How much the 1H row (count circles, TimeTimer.css: 0.0768 wide, 0.01728
 * apart, in dial-box units) shrinks so its outer circles stay inside the
 * ring's middle, with a small margin. 1 when it already fits. */
export function oneHourRowScale(size: number, clock: string, count: number): number {
  const r = dialRadius(size);
  const limit = (r * RING_INNER) / size - 0.02;
  const y = oneHourRowOffset(size, clock);
  const fits = (s: number) => {
    const d = 0.0768 * s;
    const x = ((count - 1) * (d + 0.01728 * s)) / 2;
    return Math.hypot(x, y) + d / 2 <= limit;
  };
  let s = 1;
  while (s > 0.3 && !fits(s)) s -= 0.01;
  return s;
}

export function TimerDial({
  size,
  fraction,
  color,
  showTicks = true,
  showLabels = true,
  centerText,
  centerTextSize,
  centerTextColor,
  subLabel,
  onCenterDoubleClick,
  centerEdit,
  centerTitle = false,
  ringWhite = true,
  ringQuarters = false,
}: Props) {
  const cx = size / 2;
  const cy = size / 2;
  // The same dial with the numbers on or off (see dialRadius).
  const r = dialRadius(size);

  // The center title is drawn 1.5x its usual (fitted) size. To keep the
  // gap down to the remaining-time caption the same, it moves up by however
  // much its lower half grew — half the growth in its glyph height (~0.75em).
  // The title and the remaining-time caption sit this much lower than the
  // dial's center layout — ~25px on a full-screen-sized dial (688px; 25/688
  // of the dial), scaling with it.
  const textDrop = size * 0.0364;
  const titleLayout = (text: string) => {
    const usual = fitCenterTextSize(text, size, centerTextSize);
    // Without a caption the title sits alone on the center line — kept
    // inside the ring's middle (START YOUR DAY).
    const fontSize = Math.min(
      fitCenterTextSize(text, size, (centerTextSize ?? size * 0.16 * 0.8) * 1.5),
      subLabel ? Infinity : (r * RING_INNER * 1.685) / Math.max(1, estimateTextWidth(text, 1))
    );
    const baseY = (subLabel ? cy - size * 0.045 : cy) + (centerTitle ? 0 : textDrop);
    const y = subLabel ? baseY - (fontSize - usual) * 0.375 : baseY;
    return { fontSize, y };
  };
  // With a remaining-time caption, top to bottom: the event title (small),
  // the remaining time (big), then the 1H row (TimeTimer.css).
  // (Without a caption, the title keeps the big spot.)
  // Spaced and sized after the reference design (in dial-box units).
  // (0.2132: puts the same visible gap between the title and the minutes
  // as between the minutes and the 1H row — measured on screen.)
  const smallY = cy - size * 0.2132 + textDrop;
  const bigY = cy - size * 0.056 + textDrop;
  // With a remaining-time caption, everything in the middle — titles,
  // countdown — is drawn CONTENT_SCALE times larger around a point just
  // above the center (pivotY), so it stays centered; the 1H row
  // (TimeTimer.css .time-timer__overflow) scales around the same point.
  const pivotY = cy - size * 0.019;
  const zoom = subLabel
    ? `translate(${cx} ${pivotY}) scale(${CONTENT_SCALE}) translate(${-cx} ${-pivotY})`
    : undefined;
  // (Width caps: within the ring's middle after the zoom, so a long title
  // still fits.)
  const smallFont = (text: string) =>
    Math.min(size * 0.058, (r * RING_INNER * 1.8) / CONTENT_SCALE / Math.max(1, estimateTextWidth(text, 1)));
  // The countdown's size (see the subLabel block below).
  const clockFont = (text: string) =>
    /^\d+(:\d{1,2})?$/.test(text) ? countdownLayout(size, text).font : titleLayout(text).fontSize;
  const isFull = fraction >= 0.9999;
  // Unique ids for the mask below (링 4등분).
  const clipId = useId().replace(/:/g, "");
  const path = piePath(cx, cy, r, fraction);
  const majorTicks = Array.from({ length: 12 }, (_, i) => i * 5);
  const quartersMask = ringQuarters ? `url(#${clipId}-quarters)` : undefined;

  // The numbers, small, inside the ring just past the ticks' inner ends.
  const labelRadius = r - size * 0.055;

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      width="100%"
      height="100%"
      preserveAspectRatio="xMidYMid meet"
      style={{ overflow: "visible" }}
    >
      <defs>
      </defs>

      {/* Solid white face, clipped to EXACTLY radius r — the same r
       * the stroke outline below uses — so it can never bleed past the
       * circle's true edge into the gray panel background outside it. */}
      {/* The ring's unfilled part: the same gray as an excluded (제외)
       * event in the Time Box. */}
      {/* 링 4등분: the ring itself cut into four at 12/3/6/9 o'clock — a
       * thin see-through gap across it at each (the middle covers the
       * strips' inner part). */}
      {ringQuarters && (
        <mask id={`${clipId}-quarters`} maskUnits="userSpaceOnUse" x={0} y={0} width={size} height={size}>
          <rect x={0} y={0} width={size} height={size} fill="#fff" />
          <rect className="timer-dial__quarter-gap" x={cx - QUARTER_GAP * size / 2} y={0} width={QUARTER_GAP * size} height={size} fill="#000" />
          <rect className="timer-dial__quarter-gap" x={0} y={cy - QUARTER_GAP * size / 2} width={size} height={QUARTER_GAP * size} fill="#000" />
        </mask>
      )}
      <circle className="timer-dial__face" cx={cx} cy={cy} r={r} fill="var(--color-gray-event)" mask={quartersMask} />

      <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--color-line-soft)" strokeWidth={1} mask={quartersMask} />

      {isFull ? (
        <circle cx={cx} cy={cy} r={r} fill={color} mask={quartersMask} />
      ) : (
        path && <path d={path} fill={color} mask={quartersMask} />
      )}

      {/* A ring, not a disc: the middle covers the fill, so it shows only
       * as a band around the edge (inner radius RING_INNER of r). White,
       * or — ringWhite off — the panel's own gray, reading as see-through. */}
      <circle
        className="timer-dial__ring-hole"
        cx={cx}
        cy={cy}
        r={r * RING_INNER}
        fill={ringWhite ? "var(--color-bg)" : "var(--color-panel-bg)"}
      />



      {/* 숫자 ON: a tick every minute, longer every 5 minutes. */}
      {showTicks &&
        showLabels &&
        // Drawn over the ring, so 링 4등분's gaps get their ticks too.
        Array.from({ length: 60 }, (_, m) => m).map((m) => {
            const five = m % 5 === 0;
            const p1 = polar(cx, cy, r - size * (five ? 0.03 : 0.015), m / 60);
            const p2 = polar(cx, cy, r, m / 60);
            return (
              <line
                key={"tick-" + m}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke="var(--color-ink)"
                strokeWidth={five ? 1.5 : 1}
                strokeOpacity={five ? 1 : 0.2}
              />
            );
          })}

      {showLabels &&
        majorTicks.map((m) => {
          const p = polar(cx, cy, labelRadius, m / 60);
          return (
            <text
              key={"label-" + m}
              x={p.x}
              y={p.y}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize={size * 0.025}
              fontWeight={700}
              fill="var(--color-ink)"
            >
              {m === 0 ? "0" : m}
            </text>
          );
        })}

      <g transform={zoom}>
      {centerEdit &&
        (() => {
          const title = subLabel
            ? { fontSize: smallFont(centerEdit.sizeText), y: smallY }
            : titleLayout(centerEdit.sizeText);
          const fontSize = title.fontSize;
          // -0.07em: the input's text box sits its glyphs a little lower
          // than the SVG text's dominantBaseline="middle" (measured).
          const y = title.y - fontSize * 0.07;
          return (
            <foreignObject x={0} y={y - fontSize * 0.75} width={size} height={fontSize * 1.5}>
              <div className="time-timer__center-edit-box" style={{ fontSize }}>
                {centerEdit.node}
              </div>
            </foreignObject>
          );
        })()}
      </g>

      <g transform={zoom}>
      {centerText !== undefined && centerText !== "" && (
        <text
          x={cx}
          y={subLabel ? smallY : titleLayout(centerText).y}
          textAnchor="middle"
          dominantBaseline="middle"
          fontSize={subLabel ? smallFont(centerText) : titleLayout(centerText).fontSize}
          fontWeight={800}
          fill={centerTextColor ?? "var(--color-ink)"}
          onDoubleClick={onCenterDoubleClick}
          style={onCenterDoubleClick ? { cursor: "text" } : undefined}
        >
          {centerText}
        </text>
      )}
      </g>


      <g transform={zoom}>
      <g transform={`translate(0 ${size * COUNTDOWN_NUDGE})`}>
      {subLabel &&
        (() => {
          // A "M:SS" countdown's minutes are drawn larger (0.25 of the box),
          // still fitted to the dial's width.
          // A countdown is drawn larger, still fitted to the dial's width:
          // whole minutes ("52") at 0.25 of the box; with seconds on,
          // "40:02" at 0.19 — both in full black.
          const isClock = /^\d+(:\d{1,2})?$/.test(subLabel);
          const font = clockFont(subLabel);
          const shared = {
            fontWeight: 600,
            fill: "var(--color-ink)",
            // Equal-width digits, so the number never shifts as it changes.
            style: { fontVariantNumeric: "tabular-nums" },
          } as const;
          if (!isClock) {
            return (
              <text x={cx} y={bigY} textAnchor="middle" dominantBaseline="middle" fontSize={font} opacity={0.8} {...shared}>
                {subLabel}
              </text>
            );
          }
          // Full black, centered, on a baseline that keeps the digits'
          // middle at bigY. With seconds on ("40:02") no colon: the minutes
          // here, the seconds on their own line below.
          const colon = subLabel.indexOf(":");
          const minutes = (
            <text
              className="timer-dial__min-number"
              x={cx}
              y={bigY + font * 0.36}
              textAnchor="middle"
              fontSize={font}
              {...shared}
            >
              {colon < 0 ? subLabel : subLabel.slice(0, colon)}
            </text>
          );
          if (colon < 0) return minutes;
          // The seconds: small, thin and half-faded, on their own line.
          const { secFont, secY } = countdownLayout(size, subLabel);
          return (
            <>
              {minutes}
              <text
                className="timer-dial__sec-number"
                x={cx}
                y={secY + secFont * 0.36 + size * SECONDS_NUDGE}
                textAnchor="middle"
                fontSize={secFont}
                {...shared}
                fontWeight={200}
                fillOpacity={0.5}
              >
                {subLabel.slice(colon + 1)}
              </text>
            </>
          );
        })()}
      </g>
      </g>
    </svg>
  );
}
