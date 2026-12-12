// The owner's offer-odds panel (owner test, decision 2026-12-09), as lines of
// text. zh-TW only: it is shown to the owner alone (settings.rs
// `owner_preview`) and is not a player-facing string yet. Every number is a
// model output (unverified) and the panel says what it cannot know instead of
// guessing.

import type { ComboOdds, PickCombos, TwoWays } from "../model/comboOdds";
import {
  gameOffer,
  nextScreenOdds,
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
}

/** Combo outs shown at most. */
export const PANEL_COMBO_LINES = 4;

const both = (chance: TwoWays) => `${percent(chance.three)}（全重骰 ${percent(chance.six)}）`;

/** Partners named per card at most. */
export const PANEL_PICK_PARTNERS = 2;

/**
 * One card's combo odds as its badge shows them on the open screen (Badge.tsx
 * `odds`), as ready-made zh-TW text like the rest of the owner's panel: a
 * label with its figure, the partners it counts, and what rerolling the card
 * brings (left off on a card that already completes a pair, which no reroll
 * beats).
 */
export interface BadgeOdds {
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
        label: "組合",
        value: "直接成組合",
        partners: `＋${card.completes.map(name).join("・")}`,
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
    if (reroll) {
      lines.push(
        `重骰換到更好評級：${percent(reroll.up)}（${reroll.poolSize} 張候選，已排除本局出現過的 ${reroll.dead} 張）`,
      );
    }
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
  const odds = nextScreenOdds(offer, game.nextRound, game.previous, memory.dead);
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
