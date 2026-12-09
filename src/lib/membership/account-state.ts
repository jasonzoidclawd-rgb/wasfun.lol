import { evaluateEntitlement, pickActiveEntitlement, type EntitlementKind, type EntitlementRow } from "@/lib/entitlements/core";
import { planFromEntitlement } from "@/lib/plans/plan";
import type { PlanId } from "@/lib/plans/config";

/** An entitlement row as the account page reads it: the note says where it came from. */
export interface AccountRow extends EntitlementRow {
  note?: string | null;
}

/** How the account got its current entitlement. */
export type AccountSource = "subscription" | "code" | "granted";

/**
 * Where an entitlement came from, by the note its writer leaves: the billing
 * webhooks write `stripe:<id>` / `paddle:<id>`, code redemption writes
 * `invite:<id>`, and anything else (an admin grant, the owner's bootstrap row)
 * was granted by hand. The note itself is never shown.
 */
export function entitlementSource(note: string | null | undefined): AccountSource {
  if (note && /^(stripe|paddle):/.test(note)) return "subscription";
  if (note?.startsWith("invite:")) return "code";
  return "granted";
}

/** The switches that decide which member benefits are live right now. */
export interface BenefitFlags {
  /** NEXT_PUBLIC_WASFUN_MEMBER_EXTRAS: Following, saved games, last patch's letters */
  memberExtras: boolean;
  /** NEXT_PUBLIC_WASFUN_MEMBER_PICK: This game, reroll odds, Pandora's Box on the Pick screen */
  memberPick: boolean;
  /** WASFUN_AUGMENT_STATS: member stat depth is served only while augment stats are on */
  augmentStats: boolean;
}

export interface AccountSummary {
  /** the active entitlement shown as the account's status (any kind, overlay tester included) */
  kind: EntitlementKind | null;
  /** the plan that entitlement grants: a tester or a lapsed member is Free */
  tier: PlanId;
  source: AccountSource | null;
  /** end of the active entitlement; null = no end date (or none active) */
  expiresAt: string | null;
  admin: boolean;
  /** nothing active, but something expired: what and when (revoked rows are not announced) */
  lapsed: { kind: EntitlementKind; at: string } | null;
  /** message paths of what this account gets that Free does not, only benefits that are live now */
  benefits: string[];
  /** show the Free/Member sales cards: never to someone who already holds a paid tier */
  pitch: boolean;
}

/**
 * What the account page says about a signed-in account: its tier, how it got
 * it, until when, and the benefits it holds today. A benefit is listed only
 * when the gate that serves it is open (claims rule: no promise the site does
 * not keep), so a flag-off feature never appears as something you have.
 */
export function summarizeAccount({
  rows,
  admin,
  now,
  flags,
}: {
  rows: AccountRow[];
  admin: boolean;
  now: Date;
  flags: BenefitFlags;
}): AccountSummary {
  const verdict = pickActiveEntitlement(rows, now);
  const activeRow = verdict.active ? (verdict.entitlement as AccountRow) : null;
  const kind = activeRow ? (activeRow.kind as EntitlementKind) : null;
  const tier = planFromEntitlement(kind);

  let lapsed: AccountSummary["lapsed"] = null;
  if (!activeRow) {
    for (const r of rows) {
      const v = evaluateEntitlement(r, now);
      if (!v.active && v.reason === "expired" && r.expires_at && (!lapsed || r.expires_at > lapsed.at)) {
        lapsed = { kind: r.kind as EntitlementKind, at: r.expires_at };
      }
    }
  }

  const benefits: string[] = [];
  if (tier !== "free") {
    benefits.push("memberPage.memberPlans", "plans.features.noAds");
    if (flags.augmentStats) benefits.push("plans.features.highRank", "plans.features.pickRounds", "plans.features.allCombos");
    benefits.push("membership.benefitAdvisor");
    if (flags.memberPick) benefits.push("plans.features.thisGame", "plans.features.rerollOdds", "plans.features.pandora");
    if (flags.memberExtras) benefits.push("plans.features.following", "plans.features.history");
    if (tier === "vip") benefits.push("plans.features.overlayFull");
  }

  return {
    kind,
    tier,
    source: activeRow ? entitlementSource(activeRow.note) : null,
    expiresAt: activeRow?.expires_at ?? null,
    admin,
    lapsed,
    benefits,
    // A code trial still sees the cards: subscribing is how it keeps Member after the trial.
    pitch: tier === "free" || kind === "trial",
  };
}
