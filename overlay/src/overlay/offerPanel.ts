// The owner's offer-odds panel (owner test, decision 2026-12-09), as lines of
// text. zh-TW only: it is shown to the owner alone (settings.rs
// `owner_preview`) and is not a player-facing string yet. Every number is a
// model output (unverified) and the panel says what it cannot know instead of
// guessing.

import type { ComboOdds, PickCombos, TwoWays } from "../model/comboOdds";
import { formatOneDecimal } from "../model/presentation";
import type { RerollVerdict } from "../model/rerollEv";
import {
  gameOffer,
  nextScreenOdds,
  stageHistoryOf,
  type OfferInputs,
  type OfferMemory,
  type OfferRarity,
  type WeightedReroll,
} from "../model/offerOdds";

const RARITY_WORD: Record<OfferRarity, string> = { prismatic: "稜鏡", gold: "金", silver: "銀" };
/** Cards listed for the next screen. */
export const PANEL_TOP_CARDS = 6;

export function percent(share: number): string {
  if (share > 0 && share < 0.01) return "<1%";
  return `${Math.round(share * 100)}%`;
}

export interface OfferPanelInput {
  offer: OfferInputs;
  /** The patch being played, when the site says. */
  gamePatch: string | null;
  memory: OfferMemory;
  pickOpen: boolean;
  /** The weighted reroll on the open screen, when there is one. */
  reroll: WeightedReroll | null;
  /** An augment's name in the game's language. */
  name: (slug: string) => string;
  /** Combo outs for the rounds to come (model/comboOdds.ts), worked out by the caller once per game state. */
  combos?: ComboOdds | null;
  /** The open screen card by card (model/comboOdds.ts pickCombos), worked out by the caller once per screen. */
  pickCombos?: PickCombos | null;
  /** The open screen's reroll verdict in expected win rate (model/rerollEv.ts), once per screen. */
  verdict?: RerollVerdict | null;
  /** The cards on screen the verdict was worked out for, in slot order. */
  verdictShown?: readonly string[];
}

/** Combo outs shown at most. */
export const PANEL_COMBO_LINES = 4;

const both = (chance: TwoWays) => `${percent(chance.three)}（全重骰 ${percent(chance.six)}）`;

const points = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : "±"}${formatOneDecimal(Math.abs(value), "zh-TW")}%`;
const rate = (value: number) => `${formatOneDecimal(value, "zh-TW")}%`;

const VERDICT_GAP: Record<Exclude<RerollVerdict, { ok: true }>["reason"], string> = {
  "no-values": "期望勝率：網站沒送這隻英雄的勝率資料（或少於 10 筆），不判定",
  "round-unknown": "期望勝率：不知道這是第幾輪，不判定",
  "rarity-unknown": "期望勝率：看不出這個畫面的稀有度，不判定",
  "shown-unvalued": "期望勝率：畫面上有牌沒有勝率資料，不判定",
  "deck-empty": "期望勝率：重骰牌池裡沒有有勝率的牌，不判定",
  "rule-unknown": "期望勝率：之後幾輪的稀有度規則不明，算不出燒牌成本，不判定",
};

/**
 * Compact open-screen verdict scannable in <3 seconds:
 * 1. Verdict + EV (`直接拿 <Best Card>` or `建議重骰 (+X.X% 期望勝率)`)
 * 2. Upgrade odds (`下次重骰出更強: X%（剩 k 格共 Y%）`)
 * 3. Top 2-3 unseen targets (higher-value cards in R, or cross-tier combo partners with forward hit %)
 */
export function verdictLines(verdict: RerollVerdict, name: (slug: string) => string, shown: readonly string[]): string[] {
  if (!verdict.ok) return [VERDICT_GAP[verdict.reason]];
  const best = name(shown[verdict.best]);
  if (verdict.slotsLeft === 0) return [`判定：直接拿 ${best}（${rate(verdict.bestValue)}，沒有能重骰的格子了）`];
  const lines = [
    verdict.delta > 0
      ? `判定：建議重骰（${points(verdict.delta)} 期望勝率）`
      : `判定：直接拿 ${best}（${rate(verdict.bestValue)}；重骰期望 ${points(verdict.delta)}）`,
    `下次重骰出更強：${percent(verdict.next)}（剩 ${verdict.slotsLeft} 格${verdict.total !== null && verdict.slotsLeft > 1 ? `共 ${percent(verdict.total)}` : ""}）`,
  ];
  if (verdict.targets.length) {
    lines.push(
      `目標：${verdict.targets
        .slice(0, 3)
        .map((target) => `${name(target.slug)} ${rate(target.value)}`)
        .join("・")}`,
    );
  } else if (verdict.comboTargets?.length) {
    lines.push(
      `搭檔目標：${verdict.comboTargets
        .slice(0, 3)
        .map((target) => `${name(target.slug)} ${percent(target.hitPassive)}`)
        .join("・")}`,
    );
  } else if (verdict.topUnseen?.length) {
    lines.push(
      `目標：${verdict.topUnseen
        .slice(0, 3)
        .map((target) => `${name(target.slug)} ${rate(target.value)}`)
        .join("・")}`,
    );
  }
  if (verdict.unvalued >= 0.005) lines.push(`重骰牌池有 ${percent(verdict.unvalued)} 沒有勝率資料，未計入`);
  return lines;
}

/** One card's verdict on its badge: "keep" on the best card, "reroll +x%" on each slot worth rerolling. */
export function badgeVerdict(verdict: RerollVerdict, slot: number, rerolled: boolean): { label: string; value: string } | null {
  if (!verdict.ok) return null;
  const keep = verdict.delta <= 0 || verdict.slotsLeft === 0;
  if (slot === verdict.best) return keep ? { label: "判定", value: "直接拿" } : null;
  if (keep || rerolled) return null;
  return { label: "判定", value: `重骰 ${points(verdict.delta)}` };
}

/** Partners named per card at most. */
export const PANEL_PICK_PARTNERS = 2;

export interface BadgeOdds {
  /** The card completes a listed pair with a taken augment: the badge shows it first and lights up. */
  strong?: true;
  label: string;
  value: string;
  partners: string | null;
  reroll: { label: string; value: string } | null;
}

/** The open screen card by card (model/comboOdds.ts pickCombos), keyed by slug; empty when the round is unknown. */
export function pickBadgeOdds(
  pick: PickCombos,
  name: (slug: string) => string,
  holding: boolean,
): Map<string, BadgeOdds> {
  const odds = new Map<string, BadgeOdds>();
  if (!pick.ok) return odds;
  const left = pick.later.length;
  const reroll = pick.reroll
    ? {
        label: "重骰換到組合牌",
        value:
          holding && pick.reroll.completes > 0
            ? `${percent(pick.reroll.listed)}（直接成 ${percent(pick.reroll.completes)}）`
            : percent(pick.reroll.listed),
      }
    : null;
  for (const card of pick.cards) {
    if (card.completes.length) {
      odds.set(card.slug, {
        strong: true,
        label: "強力組合",
        value: `＋${card.completes.map(name).join("・")} 直接成組合`,
        partners: null,
        reroll: null,
      });
      continue;
    }
    const named = card.partners.slice(0, PANEL_PICK_PARTNERS).map(name).join("・");
    const more = card.partners.length > PANEL_PICK_PARTNERS ? ` 等 ${card.partners.length} 張` : "";
    const partners = card.partners.length ? `搭檔 ${named}${more}` : null;
    if (!card.partners.length) {
      odds.set(card.slug, { label: "組合", value: "清單上無搭檔", partners: null, reroll });
    } else if (!card.later) {
      odds.set(card.slug, { label: "組合", value: "最後一輪補不到", partners, reroll });
    } else {
      odds.set(card.slug, {
        label: `組合·後 ${left} 輪`,
        value: `${percent(card.later.three)}｜全重骰 ${percent(card.later.six)}`,
        partners,
        reroll,
      });
    }
  }
  return odds;
}

/** The combo lines: outs for the pairs the player holds one card of, then pairs still open. */
export function comboLines(combos: ComboOdds, name: (slug: string) => string): string[] {
  if (!combos.ok) return [];
  const lines: string[] = [];
  const left = `剩下 ${combos.rounds.length} 輪`;
  for (const out of combos.outs.slice(0, PANEL_COMBO_LINES)) {
    const head = `組合 ${name(out.held)} + ${name(out.partner)}：`;
    if (out.blocked === "shown") lines.push(`${head}${name(out.partner)} 本局已出現過，不會再來`);
    else if (out.blocked === "not-in-pool") lines.push(`${head}${name(out.partner)} 不在這隻英雄的牌池`);
    else lines.push(`${head}${left}出現 ${name(out.partner)} ${both(out.chance)}`);
  }
  const live = combos.outs.filter((out) => !out.blocked).length;
  if (combos.anyOut && live > 1) lines.push(`任一組合補齊：${both(combos.anyOut)}`);
  for (const goal of combos.goals) {
    const [a, b] = goal.augments;
    lines.push(`還沒拿：${name(a)} + ${name(b)} 在不同輪都出現 ${both(goal.chance)}`);
  }
  return lines;
}

export function offerPanelLines(input: OfferPanelInput): string[] {
  const { offer, gamePatch, memory, pickOpen, reroll, name } = input;
  const lines = [`出牌機率（測試版，只有你看得到）· 模型 ${offer.patch}`];
  if (gamePatch !== offer.patch) {
    lines.push(`本局是 ${gamePatch ?? "未知"} 版，模型是 ${offer.patch} 版：不顯示`);
    return lines;
  }
  const game = gameOffer(offer, memory);
  lines.push(`本局已出現 ${memory.dead.size} 張，不會再出現`);
  if (memory.late) lines.push("overlay 開局後才開：前面的畫面沒看到，機率不完整");
  if (game.extras > 0) lines.push(`額外選擇 ${game.extras} 次：稀有度規則未知，不計入`);

  if (pickOpen) {
    // Keep open-screen box scannable in <3s: show grade-only reroll line only when EV verdict is absent/unavailable.
    if (reroll && !input.verdict?.ok) {
      lines.push(
        `重骰換到更好評級：${percent(reroll.up)}（${reroll.poolSize} 張候選，已排除本局出現過的 ${reroll.dead} 張）`,
      );
    }
    // A strong combo on screen: said first, so it is never missed.
    if (input.pickCombos?.ok) {
      for (const card of input.pickCombos.cards) {
        if (card.completes.length) {
          lines.push(`強力組合：拿 ${name(card.slug)}，和已拿的 ${card.completes.map(name).join("、")} 直接成組合`);
        }
      }
    }
    if (input.verdict) lines.push(...verdictLines(input.verdict, name, input.verdictShown ?? []));
    // The combo odds stand on each card's badge (pickBadgeOdds); only a round the overlay cannot place is said here.
    if (input.pickCombos && !input.pickCombos.ok && input.pickCombos.reason === "round-unknown") {
      lines.push("組合：不知道這是第幾輪（額外選擇或 overlay 晚開），徽章上不顯示");
    }
    return lines;
  }

  if (game.nextRound === null) {
    lines.push(
      game.regular.length === 0
        ? "還沒看到選擇畫面，不知道下一輪是第幾輪"
        : "四輪都選完了；若還有額外選擇，稀有度未知",
    );
    return lines;
  }
  const history = memory.late ? null : stageHistoryOf(game);
  const odds = nextScreenOdds(offer, game.nextRound, game.previous, memory.dead, history, memory.seenByTier);
  if (!odds) {
    lines.push(`第 ${game.nextRound} 輪：上一輪的稀有度沒看到，算不出來`);
    return lines;
  }
  const rarity = (["prismatic", "gold", "silver"] as const)
    .filter((suit) => odds.rarity[suit] > 0)
    .map((suit) => `${RARITY_WORD[suit]} ${percent(odds.rarity[suit])}`)
    .join(" · ");
  lines.push(`下一輪（第 ${odds.round} 輪）：${rarity}`);
  const top = odds.cards
    .slice(0, PANEL_TOP_CARDS)
    .map((card) => `${name(card.slug)} ${percent(card.chance)}`)
    .join(" · ");
  if (top) lines.push(`最可能出現：${top}`);
  if (input.combos) lines.push(...comboLines(input.combos, name));
  lines.push("若下一次是額外選擇（K/DA 小卡），以上不適用");
  return lines;
}
