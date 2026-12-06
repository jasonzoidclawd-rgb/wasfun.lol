"use client";

import { useSyncExternalStore } from "react";
import type { PlanId } from "./config";

const KEY = "wasfun:plan";
let current: PlanId | null = null;
let signedIn: boolean | null = null;
// The visitor's country from the edge (CF-IPCountry), on the same answer: no extra request.
let country: string | null = null;
let started = false;
const listeners = new Set<() => void>();

/** The cached plan worth acting on before the server answers: a paid plan only. */
export function trustedCachedPlan(cached: string | null): PlanId | null {
  return cached === "member" || cached === "vip" ? cached : null;
}

function load(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  try {
    // A cached paid plan hides ads sooner. A cached "free" is never trusted:
    // the visitor may have signed in since, and an ad must wait for the server.
    current = trustedCachedPlan(sessionStorage.getItem(KEY));
  } catch {
    // storage blocked: ask the server
  }
  ask(true);
}

/**
 * Ask the server again after signing in: the header stays mounted across the
 * client-side navigation that follows, so the first answer ("signed out")
 * would otherwise stand until a full reload.
 */
export function refreshPlan(): void {
  if (typeof window === "undefined") return;
  started = true;
  ask(true);
}

type PlanAnswer = { plan?: string | null; signedIn?: boolean | null; country?: string | null };

function ask(retry: boolean): void {
  fetch("/api/me/plan", { credentials: "same-origin" })
    .then((r) => (r.ok ? r.json() : { plan: null, signedIn: null }))
    .then((body: PlanAnswer) => {
      // Signed in but the plan lookup timed out (a cold server far from the
      // database): ask once more, warm, before settling on "unknown".
      if (retry && body.signedIn === true && body.plan == null) {
        setTimeout(() => ask(false), 1200);
        return;
      }
      // null (a failed answer) stays unknown: a member is never metered as signed out
      signedIn = typeof body.signedIn === "boolean" ? body.signedIn : null;
      country = typeof body.country === "string" && /^[A-Z]{2}$/.test(body.country) ? body.country : null;
      // an unknown plan (failed lookup) stays null: no ads, nothing unlocked
      const plan = trustedCachedPlan(body.plan ?? null) ?? (body.plan === "free" ? "free" : null);
      current = plan ?? current;
      try {
        if (plan) sessionStorage.setItem(KEY, plan);
      } catch {
        // fine: asked again next page
      }
      listeners.forEach((l) => l());
    })
    .catch(() => {
      // offline or failed: the plan stays unknown (or the cached paid plan), and so does sign-in
      signedIn = null;
      listeners.forEach((l) => l());
    });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  load();
  return () => listeners.delete(listener);
}

// A caller that doesn't need the plan (its feature flag is off) never asks the server.
const idle = () => () => {};

/** The visitor's plan; null until known (server render and first paint), and always null when `active` is false. */
export function usePlan(active = true): PlanId | null {
  return useSyncExternalStore(active ? subscribe : idle, () => (active ? current : null), () => null);
}

/** Whether the visitor is signed in; null until the server answers. */
export function useSignedIn(): boolean | null {
  return useSyncExternalStore(subscribe, () => signedIn, () => null);
}

/** The visitor's two-letter country (CF-IPCountry); null until the server answers or when unknown. */
export function useCountry(): string | null {
  return useSyncExternalStore(subscribe, () => country, () => null);
}
