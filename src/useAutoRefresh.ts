import { useEffect, useRef } from "react";

export const LIVE_REFRESH_MINUTES = 2;
export const LIVE_REFRESH_MS = LIVE_REFRESH_MINUTES * 60_000;

/** Executa a atualização periodicamente enquanto a aba está visível. */
export function useAutoRefresh(callback: () => void | Promise<void>, delayMs = LIVE_REFRESH_MS) {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void callbackRef.current();
      }
    }, delayMs);
    return () => window.clearInterval(id);
  }, [delayMs]);
}
