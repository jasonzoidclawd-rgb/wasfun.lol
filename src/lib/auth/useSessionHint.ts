"use client";

import { useMemo, useSyncExternalStore } from "react";
import { usePathname } from "@/i18n/navigation";
import { readSessionHint, type SessionHint } from "./session-hint";

const noSubscription = () => () => {};

/** The session cookie hint, re-read after each navigation (signing in ends in a client-side navigation). Null until mounted. */
export function useSessionHint(): SessionHint | null {
  usePathname(); // re-render, and so re-read the cookie, on every navigation
  const cookie = useSyncExternalStore(noSubscription, () => document.cookie, () => null);
  return useMemo(() => (cookie === null ? null : readSessionHint(cookie)), [cookie]);
}
