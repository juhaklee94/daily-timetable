import { useEffect, useLayoutEffect, useRef } from "react";
import { REMOTE_CHANGE_EVENT } from "../utils/cloudSync";

/** Calls `onChange(keys)` whenever records changed on another device
 * arrive here (see cloudSync's REMOTE_CHANGE_EVENT). */
export function useRemoteChange(onChange: (keys: string[]) => void) {
  const latest = useRef(onChange);
  useLayoutEffect(() => {
    latest.current = onChange;
  });
  useEffect(() => {
    const listener = (e: Event) => latest.current((e as CustomEvent<string[]>).detail);
    window.addEventListener(REMOTE_CHANGE_EVENT, listener);
    return () => window.removeEventListener(REMOTE_CHANGE_EVENT, listener);
  }, []);
}
