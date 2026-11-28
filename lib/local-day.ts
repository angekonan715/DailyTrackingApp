"use client";

import { useSyncExternalStore } from "react";
import { toDayKey } from "@/lib/dates";

function msUntilMidnight(): number {
  const next = new Date();
  next.setHours(24, 0, 0, 0);
  return Math.max(1000, next.getTime() - Date.now() + 50);
}

/** Re-render at local midnight, and when the app comes back to the screen. */
export function subscribeLocalDay(onChange: () => void): () => void {
  let timer = 0;
  const arm = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      onChange();
      arm();
    }, msUntilMidnight());
  };
  const wake = () => onChange();
  arm();
  window.addEventListener("focus", wake);
  document.addEventListener("visibilitychange", wake);
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener("focus", wake);
    document.removeEventListener("visibilitychange", wake);
  };
}

export function useLocalDay(): string {
  return useSyncExternalStore(subscribeLocalDay, toDayKey, () => "");
}
