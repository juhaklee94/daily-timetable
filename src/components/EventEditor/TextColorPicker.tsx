import { useEffect, useRef, useState } from "react";

/** 기본 팔레트: seven hues, after the 기본 tile (see the grid below). */
const PALETTE = ["#ff5233", "#fea02c", "#7fb34a", "#31a69a", "#17a7ee", "#5e6fbd", "#9b33ae"];

/** The swatch shown when no color is set (the title's default ink). */
const DEFAULT_SWATCH = "#333333";

interface Props {
  /** Unset = the title's default color. */
  value: string | undefined;
  onChange: (color: string | undefined) => void;
}

/** A swatch + ▾ button that opens the text color palette. */
export function TextColorPicker({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Closes only the palette, not the editor.
      e.stopPropagation();
      setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  const current = value?.toLowerCase();
  const swatch = (color: string) => (
    <button
      type="button"
      key={color}
      className={"color-picker__swatch" + (color === current ? " is-active" : "")}
      style={{ background: color }}
      aria-label={color}
      title={color}
      onClick={() => {
        onChange(color);
        setOpen(false);
      }}
    />
  );

  return (
    <div className="color-picker" ref={rootRef}>
      <button
        type="button"
        className="color-picker__toggle"
        aria-label="글자색"
        data-tip="글자색"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="color-picker__toggle-swatch" style={{ background: value ?? DEFAULT_SWATCH }} />
        <svg className="color-picker__chevron" viewBox="0 0 10 6" aria-hidden="true">
          <path d="M1 1 L5 5 L9 1" />
        </svg>
      </button>
      {open && (
        <div className="color-picker__popover" role="dialog" aria-label="글자색">
          <div className="color-picker__grid">
            {/* 기본: clears the color, back to each place's own default. */}
            <button
              type="button"
              className={"color-picker__swatch" + (value ? "" : " is-active")}
              style={{ background: DEFAULT_SWATCH }}
              aria-label="기본 색"
              title="기본 색"
              onClick={() => {
                onChange(undefined);
                setOpen(false);
              }}
            />
            {PALETTE.map(swatch)}
          </div>
        </div>
      )}
    </div>
  );
}
