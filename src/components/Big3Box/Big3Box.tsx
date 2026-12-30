import { MemoBox } from "../MemoBox/MemoBox";
import "./Big3Box.css";

/** The main panel's bottom-left BIG 3 box: three lines typed in by hand,
 * to the left of the MEMO box. It is the MEMO box itself (select, double-
 * click to edit, ⇧ / arrows, drag, copy / paste), 1 column of 3 cells. */
export function Big3Box({ lines, onChange }: { lines: string[]; onChange: (lines: string[]) => void }) {
  return (
    <MemoBox
      className="big3-box"
      rows={3}
      cols={1}
      label="BIG"
      placeholder="BIG"
      memo={lines.join("\n")}
      onChange={(memo) => onChange(memo.split("\n"))}
    />
  );
}
