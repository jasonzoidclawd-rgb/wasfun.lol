// Mechanic combos (owner decision 2026-12-15, card 「加機制標籤，四張都標」):
// augments whose card text makes them work together, marked from what Riot's
// card says, not from win rates. Every tag cites the fragment of the card's
// zh-TW text (public/data/augments.json `description_zh_TW`) that earns it;
// where the zh-TW text names the spell only as {{SpellName}}, the wiki text
// (`wikiDescription`) that says it is the ultimate is cited too.
// mechanicTags.test.ts fails when a fragment stops holding. A pairing here is
// a claim about how the cards work, not that the pair wins more (unverified);
// the champion is not considered (Big Shot only pays off if something crits).
// Coverage: the crit family and the ultimate's crit and recast; every other
// augment carries no tag and so never lights (a gap, not a "no").

export type MechanicTag =
  /** The champion's abilities can crit. */
  | "ability-crit"
  /** The ultimate can crit. */
  | "ult-crit"
  /** Item and damage-over-time effects can crit. */
  | "other-crit"
  /** Grants crit chance. */
  | "crit-chance"
  /** Grants crit damage. */
  | "crit-damage"
  /** Does something whenever the champion crits, or scales with crit chance. */
  | "crit-payoff"
  /** The ultimate can be cast again on a takedown. */
  | "ult-recast";

export interface MechanicCard {
  tags: { tag: MechanicTag; quote: string }[];
  /** For a card whose zh-TW text names the spell only as {{SpellName}}: the wiki's words that it is the ultimate. */
  wiki?: string;
}

export const MECHANIC_CARDS: Record<string, MechanicCard> = {
  "jeweled-gauntlet": {
    tags: [
      { tag: "ability-crit", quote: "技能可以暴擊" },
      { tag: "crit-chance", quote: "暴擊率" },
    ],
  },
  "jeweled-bracelet": {
    tags: [
      { tag: "ult-crit", quote: "」可以暴擊" },
      { tag: "crit-chance", quote: "暴擊率" },
    ],
    wiki: "Your ultimate ability can now critically strike",
  },
  vulnerability: {
    tags: [
      { tag: "other-crit", quote: "道具與持續傷害效果可以暴擊" },
      { tag: "crit-chance", quote: "暴擊率" },
    ],
  },
  rise: {
    tags: [{ tag: "ult-recast", quote: "擊殺敵方英雄時，可以重施技能" }],
    wiki: "Your ultimate ability now gains a recast",
  },
  "big-shot": { tags: [{ tag: "crit-damage", quote: "暴擊傷害" }] },
  "upgrade-infinity-edge": { tags: [{ tag: "crit-damage", quote: "額外暴擊傷害" }] },
  "its-critical": { tags: [{ tag: "crit-chance", quote: "暴擊率" }] },
  zealot: { tags: [{ tag: "crit-chance", quote: "暴擊率" }] },
  "twin-fire": { tags: [{ tag: "crit-chance", quote: "暴擊率" }] },
  "critical-missile": {
    tags: [
      { tag: "crit-payoff", quote: "暴擊時，會發射飛彈" },
      { tag: "crit-chance", quote: "暴擊率" },
    ],
  },
  "critical-rhythm": {
    tags: [
      { tag: "crit-payoff", quote: "普攻暴擊時會累加攻速" },
      { tag: "crit-chance", quote: "暴擊率" },
    ],
  },
  "double-tap": {
    tags: [
      { tag: "crit-payoff", quote: "暴擊額外施加一次命中效果" },
      { tag: "crit-chance", quote: "暴擊率" },
    ],
  },
  "soul-siphon": {
    tags: [
      { tag: "crit-payoff", quote: "暴擊造成傷害" },
      { tag: "crit-chance", quote: "暴擊率" },
    ],
  },
  "critical-healing": {
    tags: [
      { tag: "crit-payoff", quote: "治療與護盾可以暴擊" },
      { tag: "crit-chance", quote: "暴擊率" },
    ],
  },
  "tank-it-or-leave-it": {
    tags: [
      { tag: "crit-payoff", quote: "根據自身暴擊率" },
      { tag: "crit-chance", quote: "暴擊率" },
    ],
  },
  "tooth-fairy": { tags: [{ tag: "crit-payoff", quote: "暴擊敵軍會掉落牙齒" }] },
  "crit-n-cast": { tags: [{ tag: "crit-payoff", quote: "暴擊率的技能加速" }] },
  juiced: { tags: [{ tag: "crit-payoff", quote: "此傷害可暴擊" }] },
};

/**
 * Which tags work together, strongest reading first, with the reason the badge
 * gives. The gauntlet and bracelet pairing is the wiki's own: "allowing the
 * ultimate ability to critically strike twice" (both cards' wikiDescription).
 */
export const MECHANIC_LINKS: { tags: [MechanicTag, MechanicTag]; reason: string }[] = [
  { tags: ["ability-crit", "ult-crit"], reason: "大招可暴擊兩次" },
  { tags: ["ult-crit", "ult-recast"], reason: "會暴擊的大招擊殺重施" },
  { tags: ["ability-crit", "ult-recast"], reason: "會暴擊的大招擊殺重施" },
  { tags: ["ult-crit", "crit-damage"], reason: "大招暴擊吃暴擊傷害" },
  { tags: ["ability-crit", "crit-damage"], reason: "技能暴擊吃暴擊傷害" },
  { tags: ["other-crit", "crit-damage"], reason: "持續傷害暴擊吃暴擊傷害" },
  { tags: ["crit-chance", "crit-damage"], reason: "暴擊率配暴擊傷害" },
  { tags: ["crit-chance", "crit-payoff"], reason: "暴擊率觸發暴擊效果" },
];

/** What a pair of cards shares: the first link that joins them, or null. */
export function mechanicLink(a: string, b: string): string | null {
  if (a === b) return null;
  const tagsA = new Set(MECHANIC_CARDS[a]?.tags.map((entry) => entry.tag) ?? []);
  const tagsB = new Set(MECHANIC_CARDS[b]?.tags.map((entry) => entry.tag) ?? []);
  if (!tagsA.size || !tagsB.size) return null;
  for (const link of MECHANIC_LINKS) {
    const [x, y] = link.tags;
    if ((tagsA.has(x) && tagsB.has(y)) || (tagsA.has(y) && tagsB.has(x))) return link.reason;
  }
  return null;
}

export interface MechanicCombo {
  /** The held cards it works with, in the order they were taken. */
  partners: string[];
  /** Why, for the first of them. */
  reason: string;
}

/** A card on screen against the augments already taken: the ones its text works with. */
export function mechanicCombo(slug: string, held: readonly string[]): MechanicCombo | null {
  const partners: string[] = [];
  let reason: string | null = null;
  for (const partner of held) {
    const why = mechanicLink(slug, partner);
    if (!why) continue;
    partners.push(partner);
    reason ??= why;
  }
  return reason ? { partners, reason } : null;
}
