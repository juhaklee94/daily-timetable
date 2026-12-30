// A JSON backup of every saved record (all "dtb:" keys) — downloaded by
// the settings popup's [내보내기] and read back by [가져오기] (see
// BackupButtons). The same { records } shape as the hand-recovered
// backups, so those import too.

const KEY_PREFIX = "dtb:";

export interface BackupFile {
  app: "daily-timetable";
  exportedAt: string;
  /** Each key's exact saved string, as LocalStorage holds it. */
  records: Record<string, string>;
}

export function exportBackup(storage: Storage = window.localStorage): BackupFile {
  const records: Record<string, string> = {};
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith(KEY_PREFIX)) records[key] = storage.getItem(key) ?? "";
  }
  return { app: "daily-timetable", exportedAt: new Date().toISOString(), records };
}

/** A backup file's records — or an Error saying why it isn't one (nothing
 * is written for a file that fails). */
export function parseBackup(text: string): Record<string, string> | Error {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return new Error("JSON 파일이 아니에요.");
  }
  const records = (parsed as { records?: unknown } | null)?.records;
  if (!records || typeof records !== "object" || Array.isArray(records)) {
    return new Error("백업 기록(records)이 없어요.");
  }
  const entries = Object.entries(records);
  if (entries.length === 0) return new Error("백업에 기록이 하나도 없어요.");
  for (const [key, value] of entries) {
    if (!key.startsWith(KEY_PREFIX) || typeof value !== "string") {
      return new Error(`알 수 없는 기록이에요: ${key}`);
    }
    try {
      JSON.parse(value);
    } catch {
      return new Error(`손상된 기록이에요: ${key}`);
    }
  }
  return records as Record<string, string>;
}

/** The keys an import would replace with different data. */
export function overwrittenKeys(records: Record<string, string>, storage: Storage = window.localStorage): string[] {
  return Object.keys(records).filter((key) => {
    const current = storage.getItem(key);
    return current !== null && current !== records[key];
  });
}

/** Writes every record; keys not in the backup are left as they are. */
export function importBackup(records: Record<string, string>, storage: Storage = window.localStorage): void {
  for (const [key, value] of Object.entries(records)) storage.setItem(key, value);
}
