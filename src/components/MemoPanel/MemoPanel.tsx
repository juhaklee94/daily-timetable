import { useRef } from "react";
import type { DayData } from "../../types";
import { DEFAULT_SMALL_THINGS_COUNT } from "../../types";
import "./MemoPanel.css";

interface Props {
  day: DayData;
  onChange: (updater: (prev: DayData) => DayData) => void;
}

const BIG3_LABELS = ["①", "②", "③"];
const SMALL_COLS = 2;
const SMALL_ROWS = DEFAULT_SMALL_THINGS_COUNT / SMALL_COLS; // 4 rows of 2 columns

export function MemoPanel({ day, onChange }: Props) {
  const smallRefs = useRef<(HTMLInputElement | null)[]>([]);
  // Explicit composition tracking (onCompositionStart/End), used ALONGSIDE
  // e.nativeEvent.isComposing rather than instead of it — some
  // browser/IME combinations report isComposing:false on the very keydown
  // that finalizes composition, even though that keystroke is still part
  // of the same composition sequence. Relying on isComposing alone was
  // exactly what let the last Korean syllable leak into the next input:
  // Enter/Arrow navigation fired mid-composition, moved focus, and the
  // IME kept typing into whatever now had focus. No setTimeout involved —
  // this is just a second, independently-driven signal for the same fact.
  const isComposingRef = useRef(false);

  const setSmall = (idx: number, value: string) => {
    onChange((prev) => {
      const smallThings = [...prev.smallThings];
      while (smallThings.length <= idx) smallThings.push("");
      smallThings[idx] = value;
      return { ...prev, smallThings };
    });
  };

  // Exactly DEFAULT_SMALL_THINGS_COUNT (8) slots, always — no growth, no
  // shrinking, no wrap-around. Navigation is bounded to [0, 7].
  const handleSmallKey = (e: React.KeyboardEvent<HTMLInputElement>, idx: number) => {
    // Never touch focus while IME composition is active or finalizing —
    // this is the actual fix for the Korean-input bug (see isComposingRef
    // above). "Process" is how some browsers report the key during
    // composition even when isComposing itself is momentarily false.
    if (isComposingRef.current || e.nativeEvent.isComposing || e.key === "Process") {
      return;
    }

    const maxIdx = DEFAULT_SMALL_THINGS_COUNT - 1;
    const row = Math.floor(idx / SMALL_COLS);
    const col = idx % SMALL_COLS;

    if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      if (idx < maxIdx) smallRefs.current[idx + 1]?.focus();
      return;
    }

    if (e.key === "ArrowUp") {
      if (row > 0) {
        e.preventDefault();
        smallRefs.current[idx - SMALL_COLS]?.focus();
      }
      return;
    }

    if (e.key === "ArrowDown") {
      if (row < SMALL_ROWS - 1) {
        e.preventDefault();
        smallRefs.current[idx + SMALL_COLS]?.focus();
      }
      return;
    }

    if (e.key === "ArrowRight") {
      const input = e.currentTarget;
      const atEnd = input.selectionStart === input.value.length && input.selectionEnd === input.value.length;
      // Only move to the neighboring cell once the cursor is already at
      // the end of the text — otherwise let the browser move the cursor
      // normally within the current input.
      if (atEnd && col < SMALL_COLS - 1) {
        e.preventDefault();
        smallRefs.current[idx + 1]?.focus();
      }
      return;
    }

    if (e.key === "ArrowLeft") {
      const input = e.currentTarget;
      const atStart = input.selectionStart === 0 && input.selectionEnd === 0;
      if (atStart && col > 0) {
        e.preventDefault();
        smallRefs.current[idx - 1]?.focus();
      }
      return;
    }
  };

  return (
    <div className="memo-panel">
      <div className="memo-panel__section">
        <div className="memo-panel__title">
          BIG 3 <span>(꼭 해야하는 일)</span>
        </div>
        {BIG3_LABELS.map((label, idx) => (
          <div className="memo-panel__line memo-panel__line--big3" key={idx}>
            <span className="memo-panel__marker">{label}</span>
            {/* Always derived from events marked BIG in the Time Box —
             * never typed in directly (see useDayData's updateDay). */}
            <span className="memo-panel__big3-value">{day.big3[idx] ?? ""}</span>
          </div>
        ))}
      </div>

      {/* Small Things reuses .memo-panel__section directly (not a
       * separate class with its own padding) so its left/right edge is
       * GUARANTEED identical to BIG 3's — same rule, same 18px inset,
       * not a separately-tuned approximation. */}
      <div className="memo-panel__section memo-panel__section--grow">
        <div className="memo-panel__title">
          Small Things <span>(급하지 않은 일)</span>
        </div>
        <div className="memo-panel__small-list">
          {Array.from({ length: SMALL_ROWS }, (_, rowIdx) => {
            const leftIdx = rowIdx * 2;
            const rightIdx = rowIdx * 2 + 1;
            return (
              <div className="memo-panel__small-row" key={rowIdx}>
                <div className="memo-panel__small-cell">
                  <input
                    ref={(el) => {
                      smallRefs.current[leftIdx] = el;
                    }}
                    className="memo-panel__small-input"
                    value={day.smallThings[leftIdx] ?? ""}
                    onChange={(e) => setSmall(leftIdx, e.target.value)}
                    onKeyDown={(e) => handleSmallKey(e, leftIdx)}
                    onCompositionStart={() => {
                      isComposingRef.current = true;
                    }}
                    onCompositionEnd={() => {
                      isComposingRef.current = false;
                    }}
                  />
                </div>
                <div className="memo-panel__small-cell">
                  <input
                    ref={(el) => {
                      smallRefs.current[rightIdx] = el;
                    }}
                    className="memo-panel__small-input"
                    value={day.smallThings[rightIdx] ?? ""}
                    onChange={(e) => setSmall(rightIdx, e.target.value)}
                    onKeyDown={(e) => handleSmallKey(e, rightIdx)}
                    onCompositionStart={() => {
                      isComposingRef.current = true;
                    }}
                    onCompositionEnd={() => {
                      isComposingRef.current = false;
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
