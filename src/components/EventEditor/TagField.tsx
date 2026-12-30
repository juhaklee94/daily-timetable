import { useRef, useState } from "react";
import "./EventEditor.css";

/** The tag line (empty = no tag), shown as tag boxes like the one the tag
 * makes in the Time Box: the current tag, or — while there's none — this
 * day's tags, left to right (a click applies one). A click anywhere else
 * on the line (or on the current tag) puts the cursor in it: the boxes
 * hide and the tag is plain text to edit or clear, or to type a new one. */
export function TagField({
  tag,
  dayTags,
  onChange,
}: {
  tag: string | undefined;
  dayTags: string[];
  onChange: (tag: string | undefined) => void;
}) {
  const tagRef = useRef<HTMLInputElement>(null);
  // This day's tags as the popup opens (other days' aren't offered).
  const [pastTags] = useState(dayTags);
  const [tagFocused, setTagFocused] = useState(false);
  return (
    <div className="event-editor__time-row">
      <span className="event-editor__time-field-label">태그</span>
      <div
        className="event-editor__tag-field"
        onMouseDown={(e) => {
          if (e.target === tagRef.current) return;
          e.preventDefault();
          // A tag box stays until its click lands (removing it under the
          // pointer would send the click outside the popup, closing it).
          if ((e.target as HTMLElement).closest(".event-editor__tag-choice")) return;
          tagRef.current?.focus();
        }}
      >
        {!tagFocused &&
          (tag ? [tag] : pastTags).map((t) => (
            <button
              key={t}
              type="button"
              className={"event-editor__tag-choice" + (t === tag ? " is-current" : "")}
              onClick={() => (t === tag ? tagRef.current?.focus() : onChange(t))}
            >
              {t}
            </button>
          ))}
        <input
          ref={tagRef}
          className="event-editor__tag-input"
          aria-label="태그 입력"
          // Blank while the tag shows as a box (above).
          value={tagFocused ? (tag ?? "") : ""}
          onChange={(e) => onChange(e.target.value || undefined)}
          onFocus={() => setTagFocused(true)}
          onBlur={() => setTagFocused(false)}
        />
      </div>
    </div>
  );
}
