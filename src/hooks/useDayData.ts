import { useCallback, useState } from "react";
import type { DayData, GlobalSettings, TimetableSettings } from "../types";
import { dataStore } from "../utils/storage";
import { deriveBig3 } from "../utils/events";
import { logicalTodayISO } from "../utils/logicalToday";
import { useRemoteChange } from "./useRemoteChange";

export function useDayData(selectedDate: string) {
  const [day, setDay] = useState<DayData>(() => dataStore.getDay(selectedDate));
  const [loadedDate, setLoadedDate] = useState(selectedDate);
  const [globalSettings, setGlobalSettings] = useState<GlobalSettings>(() =>
    dataStore.getGlobalSettings()
  );

  // Re-derive `day` during render when the selected date changes, instead of
  // reacting after the fact in an effect (avoids an extra render + flash of
  // the previous date's data). See: "Adjusting state when a prop changes"
  // in the React docs.
  if (selectedDate !== loadedDate) {
    setLoadedDate(selectedDate);
    setDay(dataStore.getDay(selectedDate));
  }

  // Edited on another device: show it. Other days (read straight from
  // storage by the calendar) show on the re-render this causes.
  const [, setRemoteTick] = useState(0);
  useRemoteChange((keys) => {
    if (keys.includes("dtb:day:" + loadedDate)) setDay(dataStore.getDay(loadedDate));
    if (keys.includes("dtb:globalSettings")) setGlobalSettings(dataStore.getGlobalSettings());
    setRemoteTick((t) => t + 1);
  });

  const updateDay = useCallback((updater: (prev: DayData) => DayData) => {
    setDay((prev) => {
      const updated = updater(prev);
      // BIG 3 is never typed in directly — it always reflects whichever
      // events are currently marked `isBig`, recomputed on every write so
      // toggling the flag or editing a BIG-marked event's title stays in
      // sync automatically.
      // BIG order follows the day's own time order (past midnight last).
      const start = (updated.timetableSettings ?? dataStore.getGlobalSettings().defaultTimetableSettings).startTime;
      const next = { ...updated, big3: deriveBig3(updated.events, start) };
      dataStore.saveDay(next);
      return next;
    });
  }, []);

  // For a date OTHER than the one currently loaded into Timetable
  // (`loadedDate`) — e.g. the Full Calendar's evaluation view editing a
  // different day's BIG 3 marks — there's no React state for it to go
  // through, so this reads/writes `dataStore` directly. For `loadedDate`
  // itself it delegates to `updateDay` instead of touching storage
  // separately, so App's own `day` state and localStorage can never
  // diverge (a direct storage write for the loaded date would otherwise
  // get silently overwritten the next time `updateDay` saves its own,
  // now-stale, in-memory copy).
  const updateDayByDate = useCallback(
    (date: string, updater: (prev: DayData) => DayData) => {
      if (date === loadedDate) {
        updateDay(updater);
        return;
      }
      const prev = dataStore.getDay(date);
      const updated = updater(prev);
      // BIG order follows the day's own time order (past midnight last).
      const start = (updated.timetableSettings ?? dataStore.getGlobalSettings().defaultTimetableSettings).startTime;
      const next = { ...updated, big3: deriveBig3(updated.events, start) };
      dataStore.saveDay(next);
    },
    [loadedDate, updateDay]
  );

  // Changing the Time Box's start/end time only applies to the loaded
  // day; every other day keeps the default (06:00-00:00 until changed
  // via applySettingsAsDefault).
  const updateDaySettings = useCallback(
    (settings: TimetableSettings) => updateDay((prev) => ({ ...prev, timetableSettings: settings })),
    [updateDay]
  );

  // [기본적용]: makes the given start/end time the default for every day
  // that hasn't set its own — except past days with records, which first
  // get the old default pinned so they stay as they were.
  const applySettingsAsDefault = useCallback(
    (settings: TimetableSettings) => {
      dataStore.pinDefaultOnDaysBefore(logicalTodayISO(), dataStore.getGlobalSettings().defaultTimetableSettings);
      setDay(dataStore.getDay(loadedDate));
      setGlobalSettings((prev) => {
        const next = { ...prev, defaultTimetableSettings: settings };
        dataStore.saveGlobalSettings(next);
        return next;
      });
    },
    [loadedDate]
  );

  const updateColorIntensity = useCallback(
    (partial: Partial<Pick<GlobalSettings, "redIntensity" | "eventColorIntensity" | "grayIntensity">>) => {
      setGlobalSettings((prev) => {
        const next = { ...prev, ...partial };
        dataStore.saveGlobalSettings(next);
        return next;
      });
    },
    []
  );

  const toggleShowDialNumbers = useCallback(() => {
    setGlobalSettings((prev) => {
      const next = { ...prev, showDialNumbers: !prev.showDialNumbers };
      dataStore.saveGlobalSettings(next);
      return next;
    });
  }, []);

  const toggleUse24Hour = useCallback(() => {
    setGlobalSettings((prev) => {
      const next = { ...prev, use24Hour: !prev.use24Hour };
      dataStore.saveGlobalSettings(next);
      return next;
    });
  }, []);

  const toggleElapsedBlur = useCallback(() => {
    setGlobalSettings((prev) => {
      const next = { ...prev, elapsedBlur: !prev.elapsedBlur };
      dataStore.saveGlobalSettings(next);
      return next;
    });
  }, []);

  const toggleShowSeconds = useCallback(() => {
    setGlobalSettings((prev) => {
      const next = { ...prev, showSeconds: !prev.showSeconds };
      dataStore.saveGlobalSettings(next);
      return next;
    });
  }, []);

  const toggleRingWhite = useCallback(() => {
    setGlobalSettings((prev) => {
      const next = { ...prev, ringWhite: !prev.ringWhite };
      dataStore.saveGlobalSettings(next);
      return next;
    });
  }, []);

  const toggleRingQuarters = useCallback(() => {
    setGlobalSettings((prev) => {
      const next = { ...prev, ringQuarters: !prev.ringQuarters };
      dataStore.saveGlobalSettings(next);
      return next;
    });
  }, []);

  const effectiveSettings: TimetableSettings =
    day.timetableSettings ?? globalSettings.defaultTimetableSettings;

  return {
    day,
    updateDay,
    updateDayByDate,
    globalSettings,
    toggleShowDialNumbers,
    toggleUse24Hour,
    toggleElapsedBlur,
    toggleShowSeconds,
    toggleRingWhite,
    toggleRingQuarters,
    updateDaySettings,
    applySettingsAsDefault,
    updateColorIntensity,
    effectiveSettings,
  };
}
