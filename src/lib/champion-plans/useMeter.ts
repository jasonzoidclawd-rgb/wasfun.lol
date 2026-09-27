"use client";

import { useCallback, useSyncExternalStore } from "react";
import { usePlan, useSignedIn } from "@/lib/plans/usePlan";
import { METER_KEY, left, limitFor, openPlan, parseState, today, type MeterState, type Viewer } from "./meter";

const listeners = new Set<() => void>();
let snapshot = "";

function read(): unknown {
  try {
    return parseState(localStorage.getItem(METER_KEY));
  } catch {
    return null;
  }
}

function write(state: MeterState): void {
  try {
    localStorage.setItem(METER_KEY, JSON.stringify(state));
  } catch {
    // private mode: the meter only lasts this page
  }
  snapshot = JSON.stringify(state);
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => {
    if (e.key === METER_KEY) {
      snapshot = e.newValue ?? "";
      l();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

function getSnapshot(): string {
  if (!snapshot) snapshot = JSON.stringify(today(read(), new Date()));
  return snapshot;
}

/**
 * The visitor's daily plan meter. `viewer` is null until the server has said
 * who the visitor is, and nothing is spent before then, so a member never
 * loses a count to a slow lookup.
 */
export function useChampionPlanMeter() {
  const plan = usePlan();
  const signedIn = useSignedIn();
  const raw = useSyncExternalStore(subscribe, getSnapshot, () => "");
  const state = raw ? today(parseState(raw), new Date()) : null;
  // Unknown (lookup failed or not answered yet) meters nothing and spends nothing:
  // a member must never lose a count to a failed lookup.
  const viewer: Viewer | null =
    plan === "member" || plan === "vip" ? "member" : signedIn === null ? null : signedIn ? (plan === null ? null : "free") : "anon";

  const open = useCallback(
    (slug: string): { access: boolean; spent: boolean } | null => {
      if (!viewer) return null;
      const r = openPlan(today(read(), new Date()), slug, viewer);
      if (r.spent) write(r.state);
      return { access: r.access, spent: r.spent };
    },
    [viewer],
  );

  return {
    viewer,
    opened: state?.opened ?? [],
    left: state && viewer ? left(state, viewer) : null,
    limit: viewer ? limitFor(viewer) : null,
    has: (slug: string) => viewer === "member" || (state?.opened.includes(slug) ?? false),
    open,
  };
}
