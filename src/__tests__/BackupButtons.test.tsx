import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { BackupButtons } from "../components/Timetable/BackupButtons";

const backupFile = (records: Record<string, string>) =>
  new File([JSON.stringify({ records })], "backup.json", { type: "application/json" });

describe("BackupButtons — 가져오기", () => {
  const reload = vi.fn();
  const realLocation = window.location;

  beforeEach(() => {
    localStorage.clear();
    reload.mockClear();
    Object.defineProperty(window, "location", { configurable: true, value: { ...realLocation, reload } });
  });

  afterEach(() => {
    Object.defineProperty(window, "location", { configurable: true, value: realLocation });
    vi.restoreAllMocks();
  });

  it("asks first — saying how many records it replaces — then writes and reloads", async () => {
    localStorage.setItem("dtb:sleep", "{}");
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<BackupButtons />);
    fireEvent.change(screen.getByLabelText("백업 파일"), {
      target: { files: [backupFile({ "dtb:sleep": '{"a":1}', "dtb:dateEvents": "[]" })] },
    });
    await waitFor(() => expect(reload).toHaveBeenCalled());
    expect(confirm.mock.calls[0][0]).toContain("기록 2개");
    expect(confirm.mock.calls[0][0]).toContain("1개는 지금 기록을 덮어씁니다");
    expect(localStorage.getItem("dtb:sleep")).toBe('{"a":1}');
    expect(localStorage.getItem("dtb:dateEvents")).toBe("[]");
  });

  it("writes nothing when the confirm is cancelled", async () => {
    localStorage.setItem("dtb:sleep", "{}");
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<BackupButtons />);
    fireEvent.change(screen.getByLabelText("백업 파일"), { target: { files: [backupFile({ "dtb:sleep": '{"a":1}' })] } });
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    expect(localStorage.getItem("dtb:sleep")).toBe("{}");
    expect(reload).not.toHaveBeenCalled();
  });

  it("refuses a file that isn't a backup, without asking or writing", async () => {
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    const confirm = vi.spyOn(window, "confirm");
    render(<BackupButtons />);
    fireEvent.change(screen.getByLabelText("백업 파일"), {
      target: { files: [new File(["hello"], "notes.json", { type: "application/json" })] },
    });
    await waitFor(() => expect(alert).toHaveBeenCalled());
    expect(confirm).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
  });
});
