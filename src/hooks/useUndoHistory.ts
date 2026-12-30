import { useEffect, useState } from "react";
import type { DayData, EventItem } from "../types";

const MAX_UNDO_STEPS = 3;

const capped = (stack: EventItem[][]) =>
  stack.length > MAX_UNDO_STEPS ? stack.slice(stack.length - MAX_UNDO_STEPS) : stack;

export interface UndoHistory {
  canUndo: boolean;
  canRedo: boolean;
  /** Call right before applying an undoable change, with the CURRENT
   * (pre-change) day.events. Starts a new branch: clears the redo stack. */
  push: (eventsBefore: EventItem[]) => void;
  undo: () => void;
  redo: () => void;
}

/** Undo/redo of the day's events: up to MAX_UNDO_STEPS snapshots of the
 * whole events array each way. Undo restores the latest snapshot and
 * keeps the current events for redo, and vice versa. Cleared whenever the
 * shown date changes, so one day's events are never restored into another. */
export function useUndoHistory(
  day: DayData,
  onDayChange: (updater: (prev: DayData) => DayData) => void
): UndoHistory {
  // The stacks belong to the date they were recorded on; once another
  // date is shown they read as empty (and are replaced on the next change).
  const [stacks, setStacks] = useState<{ date: string; undo: EventItem[][]; redo: EventItem[][] }>({
    date: day.date,
    undo: [],
    redo: [],
  });
  const current = stacks.date === day.date ? stacks : { date: day.date, undo: [], redo: [] };
  const { undo: undoStack, redo: redoStack } = current;

  return {
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    push: (eventsBefore) => {
      setStacks({ date: day.date, undo: capped([...undoStack, eventsBefore]), redo: [] });
    },
    undo: () => {
      if (undoStack.length === 0) return;
      const restoreTo = undoStack[undoStack.length - 1];
      setStacks({ date: day.date, undo: undoStack.slice(0, -1), redo: capped([...redoStack, day.events]) });
      onDayChange((prev) => ({ ...prev, events: restoreTo }));
    },
    redo: () => {
      if (redoStack.length === 0) return;
      const restoreTo = redoStack[redoStack.length - 1];
      setStacks({ date: day.date, undo: capped([...undoStack, day.events]), redo: redoStack.slice(0, -1) });
      onDayChange((prev) => ({ ...prev, events: restoreTo }));
    },
  };
}

/** ⌘Z / Ctrl+Z undoes, ⌘⇧Z / Ctrl+Shift+Z redoes — except while typing in
 * a text field, where the field's own undo applies. */
export function useUndoShortcuts(history: UndoHistory) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== "z") return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      e.preventDefault();
      if (e.shiftKey) history.redo();
      else history.undo();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [history]);
}
