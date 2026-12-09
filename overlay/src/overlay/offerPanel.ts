// The owner's offer-odds panel (owner test, decision 2026-12-09), as lines of
// text. zh-TW only: it is shown to the owner alone (settings.rs
// `owner_preview`) and is not a player-facing string yet. Every number is a
// model output (unverified) and the panel says what it cannot know instead of
// guessing.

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
  lines.push("若下一次是額外選擇（K/DA 小卡），以上不適用");
  return lines;
}
