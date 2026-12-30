import { useRef } from "react";
import { dateToISO } from "../../utils/time";
import { exportBackup, importBackup, overwrittenKeys, parseBackup } from "../../utils/backup";

/** [내보내기] / [가져오기] in the settings popup: every saved record as a
 * JSON file, and back. Importing asks first (saying how many records it
 * would replace), then reloads so the whole app reads the new data. */
export function BackupButtons() {
  const fileRef = useRef<HTMLInputElement>(null);

  const download = () => {
    const blob = new Blob([JSON.stringify(exportBackup(), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `daily-timetable-backup-${dateToISO(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Cleared so picking the same file again still fires onChange.
    e.target.value = "";
    if (!file) return;
    const records = parseBackup(await file.text());
    if (records instanceof Error) {
      window.alert(`가져올 수 없어요. ${records.message}\n아무것도 바뀌지 않았어요.`);
      return;
    }
    const total = Object.keys(records).length;
    const replaced = overwrittenKeys(records).length;
    const ok = window.confirm(
      `기록 ${total}개를 가져옵니다.\n` +
        (replaced > 0 ? `이 중 ${replaced}개는 지금 기록을 덮어씁니다.\n` : "덮어쓰는 기록은 없어요.\n") +
        "파일에 없는 기록은 그대로 둡니다.\n\n계속할까요?"
    );
    if (!ok) return;
    importBackup(records);
    window.location.reload();
  };

  return (
    <>
      <button type="button" className="timetable__settings-toggle" onClick={download} title="모든 기록을 JSON 파일로 저장">
        내보내기
      </button>
      <button
        type="button"
        className="timetable__settings-toggle"
        onClick={() => fileRef.current?.click()}
        title="백업 JSON 파일에서 기록 불러오기"
      >
        가져오기
      </button>
      <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={onFile} aria-label="백업 파일" />
    </>
  );
}
