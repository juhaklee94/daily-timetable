import { createClient } from "@supabase/supabase-js";

/** The Supabase project. The publishable key is meant to be public: what
 * a signed-in user can read or write is decided by the table's row-level
 * security (each row belongs to one user), not by this key. */
const SUPABASE_URL = "https://qdigwszdaiidtjqzrxki.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_ztULEioQy_n4JM-E-FVLtg_OtmE8fOg";

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

/** The table: one row per saved key (user_id, key) → value. */
const TABLE = "kv";
/** Only the app's own records sync (not e.g. a device's window width). */
const SYNCED_PREFIX = "dtb:";
/** Keys changed on this device but not yet saved to the cloud — kept in
 * localStorage so edits made offline still go up later. */
const PENDING_KEY = "dtbsync:pending";
const FLUSH_DELAY_MS = 800;
const START_WAIT_MS = 3000;

export const isSyncedKey = (key: string) =>
  key.startsWith(SYNCED_PREFIX) && key !== "dtb:timeboxFullWidth";

function readPending(): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(PENDING_KEY) ?? "[]");
    return new Set(Array.isArray(v) ? v.filter((k) => typeof k === "string") : []);
  } catch {
    return new Set();
  }
}

function writePending(keys: Set<string>) {
  if (keys.size === 0) localStorage.removeItem(PENDING_KEY);
  else localStorage.setItem(PENDING_KEY, JSON.stringify([...keys]));
}

let userId: string | null = null;
let flushTimer: number | undefined;
let flushing = false;

/** A key was changed on this device: save it to the cloud shortly. */
export function markChanged(key: string) {
  if (!isSyncedKey(key)) return;
  localWriteAt.set(key, Date.now());
  const pending = readPending();
  pending.add(key);
  writePending(pending);
  scheduleFlush();
}

function scheduleFlush(delay = FLUSH_DELAY_MS) {
  clearTimeout(flushTimer);
  flushTimer = window.setTimeout(() => void flush(), delay);
}

/** Saves every pending key to the cloud (its current local value, or a
 * delete if it's gone). Keys that fail stay pending for the next try. */
async function flush() {
  if (!userId || flushing) return;
  const pending = readPending();
  if (pending.size === 0) return;
  flushing = true;
  try {
    const upserts: { user_id: string; key: string; value: string; updated_at: string }[] = [];
    const deletes: string[] = [];
    const now = new Date().toISOString();
    for (const key of pending) {
      const value = localStorage.getItem(key);
      if (value === null) deletes.push(key);
      else upserts.push({ user_id: userId, key, value, updated_at: now });
    }
    if (upserts.length) {
      const { error } = await supabase.from(TABLE).upsert(upserts);
      if (error) throw error;
    }
    if (deletes.length) {
      const { error } = await supabase.from(TABLE).delete().eq("user_id", userId).in("key", deletes);
      if (error) throw error;
    }
    // Only clear what was sent — a key changed again meanwhile was
    // re-added and is still pending with its newer value.
    const after = readPending();
    for (const key of pending) {
      const sent = upserts.find((u) => u.key === key)?.value ?? null;
      if (localStorage.getItem(key) === sent) after.delete(key);
    }
    writePending(after);
    if (after.size) scheduleFlush();
  } catch {
    // Offline or a server hiccup: try again later.
    scheduleFlush(15000);
  } finally {
    flushing = false;
  }
}

/** Fired on `window` after records changed by another device were
 * written into this device's storage; `detail` is the list of keys. The
 * app's hooks re-read just those, so the screen updates in place. */
export const REMOTE_CHANGE_EVENT = "dtb:remote-change";

/** When this device last changed each key: a cloud copy older than that
 * is a stale echo of an earlier edit and must not overwrite the newer one. */
const localWriteAt = new Map<string, number>();

/** Writes cloud rows into local storage (skipping keys with unsent local
 * edits, and stale copies) and tells the app which keys changed. */
function applyRemote(rows: { key: string; value: string | null; updated_at?: string }[]): string[] {
  const pending = readPending();
  const changed: string[] = [];
  for (const row of rows) {
    if (pending.has(row.key) || !isSyncedKey(row.key)) continue;
    const wroteAt = localWriteAt.get(row.key);
    if (wroteAt && row.updated_at && Date.parse(row.updated_at) < wroteAt) continue;
    if (localStorage.getItem(row.key) === row.value) continue;
    if (row.value === null) localStorage.removeItem(row.key);
    else localStorage.setItem(row.key, row.value);
    changed.push(row.key);
  }
  if (changed.length) window.dispatchEvent(new CustomEvent(REMOTE_CHANGE_EVENT, { detail: changed }));
  return changed;
}

/**
 * Brings this device up to date with the cloud. Returns the keys that
 * changed here.
 *
 * - Cloud value wins for every key, except keys with an unsent local
 *   change (those go up instead).
 * - First time ever (the cloud has nothing yet): this device's records
 *   are uploaded — that's how the existing data moves to the cloud.
 * - A key missing from the cloud is never deleted here.
 */
export async function pull(): Promise<string[]> {
  if (!userId) return [];
  const { data, error } = await supabase.from(TABLE).select("key,value,updated_at");
  if (error) throw error;
  if (data.length === 0) {
    const pending = readPending();
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)!;
      if (isSyncedKey(key)) pending.add(key);
    }
    writePending(pending);
    await flush();
    return [];
  }
  const changed = applyRemote(data as { key: string; value: string; updated_at: string }[]);
  if (readPending().size) void flush();
  return changed;
}

/** Starts syncing for the signed-in user: an initial pull; then every
 * change saved from another device arrives within about a second
 * (Supabase Realtime) and shows on screen without a reload; plus a full
 * pull whenever the app comes back to the front or back online, in case
 * anything was missed meanwhile. */
export async function startSync(id: string): Promise<void> {
  userId = id;
  // Waits for the cloud at most START_WAIT_MS (the client retries a
  // failed request for a while): offline or slow, the app opens on this
  // device's copy, and a late answer updates the screen when it comes.
  const first = pull().catch(() => []);
  await Promise.race([first, new Promise((r) => setTimeout(r, START_WAIT_MS))]);

  supabase
    .channel("kv-changes")
    .on("postgres_changes", { event: "*", schema: "public", table: TABLE, filter: `user_id=eq.${id}` }, (payload) => {
      if (payload.eventType === "DELETE") {
        const key = (payload.old as { key?: string }).key;
        if (key) applyRemote([{ key, value: null }]);
      } else {
        applyRemote([payload.new as { key: string; value: string; updated_at: string }]);
      }
    })
    .subscribe();

  const refresh = () => {
    if (document.visibilityState !== "visible") return;
    pull().catch(() => {
      /* offline */
    });
  };
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("online", () => {
    void flush();
    refresh();
  });
}
