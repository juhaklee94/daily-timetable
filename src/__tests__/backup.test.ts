import { describe, it, expect, beforeEach } from "vitest";
import { exportBackup, importBackup, overwrittenKeys, parseBackup } from "../utils/backup";

describe("backup export / import", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("exports every dtb: record exactly as saved, and nothing else", () => {
    localStorage.setItem("dtb:day:2026-10-18", '{"date":"2026-10-18","events":[]}');
    localStorage.setItem("dtb:sleep", "{}");
    localStorage.setItem("other-app", "x");
    expect(exportBackup().records).toEqual({
      "dtb:day:2026-10-18": '{"date":"2026-10-18","events":[]}',
      "dtb:sleep": "{}",
    });
  });

  it("round-trips: an exported file imports back to the same records", () => {
    localStorage.setItem("dtb:dateEvents", "[]");
    localStorage.setItem("dtb:globalSettings", '{"use24Hour":false}');
    const text = JSON.stringify(exportBackup());
    localStorage.clear();
    const records = parseBackup(text);
    if (records instanceof Error) throw records;
    importBackup(records);
    expect(localStorage.getItem("dtb:dateEvents")).toBe("[]");
    expect(localStorage.getItem("dtb:globalSettings")).toBe('{"use24Hour":false}');
  });

  it("reads the hand-recovered backup files (same { records } shape)", () => {
    const records = parseBackup(JSON.stringify({ origin: "http://localhost:5173", records: { "dtb:sleepGoals": "[0,7]" } }));
    expect(records).toEqual({ "dtb:sleepGoals": "[0,7]" });
  });

  it("rejects files that aren't backups, without writing anything", () => {
    expect(parseBackup("not json")).toBeInstanceOf(Error);
    expect(parseBackup("{}")).toBeInstanceOf(Error);
    expect(parseBackup('{"records":{}}')).toBeInstanceOf(Error);
    expect(parseBackup('{"records":{"other":"1"}}')).toBeInstanceOf(Error);
    expect(parseBackup('{"records":{"dtb:day:2026-10-18":"{broken"}}')).toBeInstanceOf(Error);
    expect(localStorage.length).toBe(0);
  });

  it("lists only the existing records an import would change", () => {
    localStorage.setItem("dtb:sleep", "{}");
    localStorage.setItem("dtb:dateEvents", "[]");
    expect(overwrittenKeys({ "dtb:sleep": '{"2026-10-18":1}', "dtb:dateEvents": "[]", "dtb:sleepGoals": "[]" })).toEqual([
      "dtb:sleep",
    ]);
  });

  it("leaves records that aren't in the backup untouched", () => {
    localStorage.setItem("dtb:day:2026-10-17", "{}");
    importBackup({ "dtb:day:2026-10-18": "{}" });
    expect(localStorage.getItem("dtb:day:2026-10-17")).toBe("{}");
    expect(localStorage.getItem("dtb:day:2026-10-18")).toBe("{}");
  });
});
