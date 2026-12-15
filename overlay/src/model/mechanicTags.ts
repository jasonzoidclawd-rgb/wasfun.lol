// Mechanic combos (owner decision 2026-12-15, card 「加機制標籤，四張都標」):
// augments whose card text makes them work together, marked from what Riot's
// card says, not from win rates. Every tag cites the fragment of the card's
// zh-TW text (public/data/augments.json `description_zh_TW`) that earns it;
// where the zh-TW text names the spell only as {{SpellName}}, the wiki text
// (`wikiDescription`) that says it is the ultimate is cited too.
// mechanicTags.test.ts fails when a fragment stops holding. A pairing here is
// a claim about how the cards work, not that the pair wins more (unverified);
// the champion is not considered (Big Shot only pays off if something crits).
// Coverage (owner, 2026-12-15 「其他的乘算機制也都列出來」): every active
// augment whose text multiplies with another's, one source and one multiplier
// or payoff per link; an augment with no tag never lights (a gap, not a "no").

export type MechanicTag =
  // Crit: what can crit, what adds chance or damage, what pays off on a crit.
  | "ability-crit"
  | "ult-crit"
  | "other-crit"
  | "crit-chance"
  | "crit-damage"
  | "crit-payoff"
  // The ultimate: recast on a takedown, its cooldown, what its cast sets off.
  | "ult-recast"
  | "ult-haste"
  | "ult-cast-payoff"
  // Attacks: extra on-hit applications, attack speed, what each hit sets off.
  | "onhit-extra"
  | "attack-speed"
  | "onhit-payoff"
  // Abilities: haste, what turns haste into something else, what each cast sets off.
  | "haste"
  | "haste-convert"
  | "cast-payoff"
  /** Raises the damage of the champion's abilities. */
  | "ability-amp"
  // Stats: a flat source, a percent that multiplies it, a converter that turns it into something else.
  | "ap-source"
  | "ap-percent"
  | "ap-convert"
  | "ad-source"
  | "ad-percent"
  | "ad-convert"
  | "adaptive-percent"
  | "hp-source"
  | "hp-percent"
  | "hp-payoff"
  | "resist-source"
  | "resist-percent"
  | "resist-payoff"
  | "ms-source"
  | "ms-payoff"
  // Heals and shields: their power, what giving one sets off.
  | "heal-power"
  | "heal-payoff"
  // Mana spent, burns, dashes and flashes, snowballs, augment damage.
  | "mana-spend"
  | "mana-payoff"
  | "dot-source"
  | "dot-payoff"
  | "dash-haste"
  | "dash-payoff"
  | "snowball-haste"
  | "snowball-payoff"
  | "aug-damage"
  | "aug-amp";

export interface MechanicCard {
  tags: { tag: MechanicTag; quote: string }[];
  /** For a card whose zh-TW text names the spell only as {{SpellName}}: the wiki's words that it is the ultimate. */
  wiki?: string;
}

/** One card's tags as [tag, fragment of its zh-TW text] pairs. */
const card = (...tags: [MechanicTag, string][]): MechanicCard => ({ tags: tags.map(([tag, quote]) => ({ tag, quote })) });

export const MECHANIC_CARDS: Record<string, MechanicCard> = {
  // Crit
  "jeweled-gauntlet": card(["ability-crit", "技能可以暴擊"], ["crit-chance", "暴擊率"]),
  "jeweled-bracelet": { ...card(["ult-crit", "」可以暴擊"], ["crit-chance", "暴擊率"]), wiki: "Your ultimate ability can now critically strike" },
  vulnerability: card(["other-crit", "道具與持續傷害效果可以暴擊"], ["crit-chance", "暴擊率"]),
  "big-shot": card(["crit-damage", "暴擊傷害"], ["ad-source", "額外物攻"]),
  "upgrade-infinity-edge": card(["crit-damage", "額外暴擊傷害"]),
  "its-critical": card(["crit-chance", "暴擊率"]),
  zealot: card(["crit-chance", "暴擊率"], ["attack-speed", "攻速"]),
  "twin-fire": card(["crit-chance", "暴擊率"], ["cast-payoff", "造成技能傷害時"], ["aug-damage", "發射1+"]),
  "critical-rhythm": card(["crit-payoff", "普攻暴擊時會累加攻速"], ["crit-chance", "暴擊率"], ["attack-speed", "累加攻速"]),
  "double-tap": card(["crit-payoff", "暴擊額外施加一次命中效果"], ["crit-chance", "暴擊率"], ["onhit-extra", "額外施加一次命中效果"]),
  "soul-siphon": card(["crit-payoff", "暴擊造成傷害"], ["crit-chance", "暴擊率"]),
  "critical-healing": card(["crit-payoff", "治療與護盾可以暴擊"], ["crit-chance", "暴擊率"], ["heal-power", "治療量或護盾量提升40%"]),
  "tank-it-or-leave-it": card(["crit-payoff", "根據自身暴擊率"], ["crit-chance", "暴擊率"]),
  "tooth-fairy": card(["crit-payoff", "暴擊敵軍會掉落牙齒"]),
  juiced: card(["crit-payoff", "此傷害可暴擊"], ["onhit-payoff", "命中會造成"], ["aug-damage", "魔法傷害"]),

  // The ultimate
  rise: { ...card(["ult-recast", "擊殺敵方英雄時，可以重施技能"]), wiki: "Your ultimate ability now gains a recast" },
  "ultimate-recursion": card(["ult-haste", "大絕加速"]),
  "ultimate-awakening": card(["ult-haste", "增加30大絕加速"], ["ult-cast-payoff", "施放大絕後，重置基礎技能"]),
  "stuck-in-here-with-me": card(["ult-haste", "獲得30大絕技能加速"], ["ult-cast-payoff", "施放大絕後"]),
  "ultimate-revolution": card(["ult-haste", "重置其冷卻時間"]),
  "arcane-axiom": card(["ult-haste", "返還大絕總冷卻時間的一部分"]),
  "final-form": card(["ult-cast-payoff", "施放大絕後"], ["hp-payoff", "最大生命護盾"]),
  "its-killing-time": card(["ult-cast-payoff", "施放大絕後"]),
  "cant-touch-this": card(["ult-cast-payoff", "施放大絕時"]),
  "ultimate-unstoppable": card(["ult-cast-payoff", "使用大絕後"]),
  "fey-magic": card(["ult-cast-payoff", "使用大絕造成傷害"]),

  // Attacks
  "dual-wield": card(["onhit-extra", "普攻會射出一道箭矢，施加"], ["attack-speed", "總攻速"]),
  "ethereal-weapon": card(["onhit-extra", "技能會施加"]),
  typhoon: card(["onhit-extra", "普攻會朝額外一名目標射出飛彈"]),
  bees: card(["onhit-extra", "蜜蜂會附加命中效果"], ["dot-source", "在一小段時間內造成"], ["aug-damage", "爆炸的蜂巢"]),
  "mystic-punch": card(["onhit-payoff", "會縮短技能冷卻時間1.25秒"]),
  firebrand: card(["onhit-payoff", "造成燃燒效果"], ["dot-source", "持續造成傷害"]),
  reload: card(["onhit-payoff", "會縮短該技能冷卻時間"]),
  "shrink-ray": card(["onhit-payoff", "會使目標的傷害和體型降低15%"]),
  "tickle-monster": card(["onhit-payoff", "命中時，普攻造成額外魔法傷害"], ["ad-convert", "物攻會轉換為"], ["attack-speed", "攻速"]),
  "third-times-the-harm": card(["onhit-payoff", "每連續第三次普攻"]),
  "heavy-hitter": card(["onhit-payoff", "你的普攻額外造成"], ["hp-payoff", "最大生命3.5%"]),
  "hands-off-the-talent": card(["onhit-payoff", "會於命中時額外造成物理傷害"]),
  marksmage: card(["onhit-payoff", "你的普攻造成"], ["ap-convert", "75%魔攻"]),
  "light-em-up": card(["onhit-payoff", "每第4次普攻"], ["aug-damage", "發射4枚飛彈"]),
  deft: card(["attack-speed", "60%攻速"]),
  "upgrade-sword-of-blossoming-dawn": card(["attack-speed", "增加100%攻速"]),
  "still-here": card(["attack-speed", "獲得攻速"]),
  "lonely-warrior": card(["attack-speed", "獲得攻速"], ["resist-source", "物防和魔防"]),
  "get-excited": card(["attack-speed", "攻速"], ["ms-source", "增加跑速"]),
  "flow-of-spirit": card(["attack-speed", "提升攻速"]),
  "lil-extra-help": card(["attack-speed", "攻速"]),
  "tap-dancer": card(["attack-speed", "根據跑速獲得攻速"], ["ms-payoff", "根據跑速獲得攻速"]),

  // Abilities
  recursion: card(["haste", "增加60技能加速"]),
  "infinite-recursion": card(["haste", "增加60技能加速"]),
  eureka: card(["haste", "的技能加速"], ["ap-convert", "相當於30%魔攻的技能加速"]),
  "purist-caster": card(["haste", "將所有攻速轉換為技能加速"]),
  "bread-and-butter": card(["haste", "獲得100技能加速"]),
  "bread-and-cheese": card(["haste", "獲得100技能加速"]),
  "bread-and-jam": card(["haste", "獲得100技能加速"]),
  "shrink-engine": card(["haste", "技能加速"], ["ms-source", "跑速"]),
  "back-to-basics": card(["haste", "獲得技能加速"], ["heal-power", "治療、護盾"], ["ability-amp", "增加技能傷害"]),
  "spin-to-win": card(["ability-amp", "並額外造成"], ["haste", "增加30技能加速"]),
  "with-haste": card(["haste-convert", "獲得等同於技能加速70%的跑速"], ["ms-source", "的跑速"]),
  "one-hit-wonder": card(["haste-convert", "但不再受益於技能加速"]),
  archmage: card(["cast-payoff", "施放技能時，會返還"]),
  "magic-missile": card(["cast-payoff", "造成技能傷害會對目標發射3枚飛彈"], ["aug-damage", "發射3枚飛彈"]),
  "phenomenal-evil": card(["cast-payoff", "使用技能對敵方英雄造成傷害後"], ["ap-source", "永久增加1魔攻"]),
  "the-boom-and-the-bass": card(["cast-payoff", "施放技能後，下一次普攻"]),
  "armored-impact": card(["cast-payoff", "施放技能後，下一次普攻"]),
  "bouncing-bees": card(["cast-payoff", "施放技能後，下一次普攻會彈跳"], ["ad-source", "物攻"]),
  "double-time": card(["cast-payoff", "短時間內連續用2個不同技能"]),
  "upgrade-ravenous-hydra": card(["cast-payoff", "技能命中時，對敵軍觸發劈砍"]),
  "sap-magic": card(["cast-payoff", "施放技能會縮短此效果的冷卻時間"]),
  "searing-dawn": card(["cast-payoff", "技能會標記敵軍"]),
  "infernal-conduit": card(["cast-payoff", "技能附加可累加的燃燒"], ["dot-source", "此效果會持續造成傷害"], ["dot-payoff", "燃燒效果可縮短基礎技能冷卻時間"]),
  "master-of-duality": card(["cast-payoff", "傷害技能則可增加物攻"], ["ap-source", "普攻可累加魔攻"], ["ad-source", "可增加物攻"]),

  // Stats
  "lich-brain": card(["ap-source", "魔攻"]),
  "witchful-thinking": card(["ap-source", "魔攻"]),
  "ominous-pact": card(["ap-source", "獲得魔攻"]),
  "heavy-is-the-crown": card(["ap-source", "魔攻"], ["ad-source", "增加物攻"], ["attack-speed", "攻速"]),
  "no-mana-no-problem": card(["ap-source", "轉換 為魔攻"], ["ap-percent", "總魔攻提升15%"]),
  adapt: card(["ap-percent", "增加15%魔攻"], ["ad-convert", "將額外物攻轉換為魔攻"]),
  "big-brain": card(["ap-convert", "1魔攻增加3護盾"]),
  "blunt-force": card(["ad-percent", "20%物攻"]),
  escapade: card(["ad-percent", "增加15%物攻"], ["ap-convert", "將魔攻轉換為額外物攻"]),
  "draw-your-sword": card(["ad-source", "增加物攻"], ["hp-source", "生命"], ["attack-speed", "攻速"]),
  goliath: card(["hp-percent", "增加35%生命"], ["adaptive-percent", "15%適性之力"]),
  "hand-of-baron": card(["adaptive-percent", "增加25%適性之力"]),
  "celestial-body": card(["hp-source", "增加1500生命"]),
  "tank-engine": card(["hp-source", "增加體型和最大生命"]),
  "soul-eater": card(["hp-source", "獲得30最大生命"]),
  "mind-to-matter": card(["hp-source", "增加最大生命"]),
  "growth-spurt": card(["hp-source", "賦予你最大生命"]),
  "mosh-monster": card(["hp-source", "額外生命"]),
  "gift-of-the-drowned": card(["hp-payoff", "額外生命會轉換"]),
  "pressure-cooker": card(["hp-payoff", "傷害隨你的最大生命成長"], ["dot-source", "附加一層燃燒"]),
  fortified: card(["resist-percent", "將額外物防提高"], ["resist-source", "物防"]),
  "mystic-guard": card(["resist-percent", "將額外魔防提高"], ["resist-source", "魔防"]),
  "outlaws-grit": card(["resist-source", "增加12物防和魔防"], ["dash-payoff", "使用衝刺、閃現或傳送技能後"]),
  "stay-resolute": card(["resist-source", "物防和魔防"]),
  "steadfaster-presence": card(["resist-source", "增加額外物防、魔防"]),
  "titans-resolve": card(["resist-source", "物防、魔防"]),
  "protein-shake": card(["resist-payoff", "根據額外物防和魔防"], ["heal-power", "治療量和護盾量"]),
  "leg-day": card(["ms-source", "獲得50跑速"]),
  homeguard: card(["ms-source", "跑速"]),
  "giant-slayer": card(["ms-source", "獲得跑速"]),
  "dont-blink": card(["ms-payoff", "每高出目標10跑速"]),

  // Heals and shields
  "first-aid-kit": card(["heal-power", "增加20%治療與護盾強度"]),
  "empyrean-promise": card(["heal-power", "增加 15%治療量和護盾量"]),
  "all-for-you": card(["heal-power", "治療和護盾效果提升"]),
  "wee-woo-wee-woo": card(["heal-power", "治療和護盾效果越強"]),
  overflow: card(
    ["heal-power", "技能的治療、護盾以及傷害提升"],
    ["mana-spend", "你的魔力消耗加倍"],
    ["ability-amp", "傷害提升"],
  ),
  "circle-of-death": card(["heal-payoff", "施展治療和生命回復時"], ["aug-damage", "造成魔法傷害"]),
  "spirit-bomb": card(["heal-payoff", "對友方英雄進行治療和護盾會累積"]),
  "enchanting-butterflies": card(["heal-payoff", "為友方英雄治療或賦予護盾時"], ["aug-damage", "造成魔法傷害"]),
  "sonic-boom": card(["heal-payoff", "治療、或賦予友軍護盾時"], ["aug-damage", "造成傷害與緩速"]),
  "sound-barrier": card(["heal-payoff", "賦予友軍護盾時"]),
  "windspeakers-blessing": card(["heal-payoff", "治療與護盾效果同時會增加"]),
  "empowered-by-the-faithful": card(["heal-payoff", "給予友軍治療或護盾時"]),
  "mighty-shield": card(["heal-payoff", "獲得護盾時"]),

  // Mana, dashes and flashes, snowballs, augment damage
  "blue-barrier": card(["mana-payoff", "消耗的魔力會轉換為護盾"]),
  dashing: card(["dash-haste", "衝刺、跳躍、閃現或傳送技能獲得175技能加速"]),
  flashy: card(["dash-haste", "次閃現"]),
  "flash-2": card(["dash-haste", "第二次閃現"]),
  earthwake: card(["dash-payoff", "施放衝刺、閃現或傳送技能後"], ["aug-damage", "軌跡會在0.75秒後引爆"]),
  "shadow-runner": card(["dash-payoff", "使用衝刺、閃現或傳送技能"]),
  "swift-and-safe": card(["dash-payoff", "衝刺或閃現後"]),
  flashbang: card(["dash-payoff", "閃現會觸發爆炸"], ["aug-damage", "觸發爆炸"]),
  "biggest-snowball-ever": card(["snowball-haste", "雪球增加100技能加速"], ["snowball-payoff", "雪球會緩速、擊飛英雄並造成額外傷害"]),
  "holy-snowball": card(["snowball-haste", "雪球增加100技能加速"], ["snowball-payoff", "使用雪球衝刺時，短暫進入無敵狀態"]),
  pinball: card(["snowball-haste", "你的雪球獲得技能加速"], ["snowball-payoff", "會造成額外真實傷害"]),
  snowday: card(["snowball-haste", "你的雪球獲得100技能加速"], ["snowball-payoff", "命中敵軍時會造成額外魔法傷害"]),
  "forged-by-the-master": card(["aug-amp", "道具與增幅裝置的傷害提升"]),
  firefox: card(["aug-damage", "造成魔法傷害"]),
  "ok-boomerang": card(["aug-damage", "發射回力鏢"]),
  "slime-time": card(["aug-damage", "造成魔法傷害"]),
  "endless-decimation": card(["aug-damage", "造成物理傷害"]),
  "hextech-soul": card(["aug-damage", "閃電炸裂"]),
  cruelty: card(["aug-damage", "召喚一顆"]),
  porcupine: card(["aug-damage", "向四周爆裂"]),
  "from-downtown": card(["aug-damage", "召喚隕石"]),
  "dive-bomber": card(["aug-damage", "死亡時爆炸"]),
  goldrend: card(["aug-damage", "造成額外魔法傷害"]),
  "takeem-down-down-down": card(["aug-damage", "造成額外魔法傷害"]),
  "infernal-soul": card(["aug-damage", "造成額外傷害"]),
};

/**
 * Which tags work together (multiply rather than add), strongest reading first, with the reason the badge gives.
 * The gauntlet and bracelet pairing is the wiki's own: "allowing the ultimate ability to critically strike twice"
 * (both cards' wikiDescription).
 */
export const MECHANIC_LINKS: { tags: [MechanicTag, MechanicTag]; reason: string }[] = [
  { tags: ["ability-crit", "ult-crit"], reason: "大招可暴擊兩次" },
  { tags: ["ult-crit", "ult-recast"], reason: "會暴擊的大招擊殺重施" },
  { tags: ["ability-crit", "ult-recast"], reason: "會暴擊的大招擊殺重施" },
  { tags: ["ability-crit", "ability-amp"], reason: "技能暴擊再吃技能增傷" },
  { tags: ["ult-crit", "crit-damage"], reason: "大招暴擊吃暴擊傷害" },
  { tags: ["ability-crit", "crit-damage"], reason: "技能暴擊吃暴擊傷害" },
  { tags: ["other-crit", "crit-damage"], reason: "持續傷害暴擊吃暴擊傷害" },
  { tags: ["other-crit", "dot-source"], reason: "持續傷害可以暴擊" },
  { tags: ["crit-chance", "crit-damage"], reason: "暴擊率配暴擊傷害" },
  { tags: ["crit-chance", "crit-payoff"], reason: "暴擊率觸發暴擊效果" },
  { tags: ["ult-haste", "ult-cast-payoff"], reason: "大招冷卻越短觸發越多" },
  { tags: ["onhit-extra", "onhit-payoff"], reason: "多觸發一次命中效果" },
  { tags: ["attack-speed", "onhit-payoff"], reason: "攻速越快觸發越多" },
  { tags: ["haste", "haste-convert"], reason: "技能加速轉換放大" },
  { tags: ["haste", "cast-payoff"], reason: "冷卻越短觸發越多" },
  { tags: ["ap-percent", "ap-source"], reason: "百分比放大魔攻" },
  { tags: ["ap-convert", "ap-source"], reason: "魔攻轉換放大" },
  { tags: ["ap-convert", "ap-percent"], reason: "魔攻轉換放大" },
  { tags: ["ad-percent", "ad-source"], reason: "百分比放大物攻" },
  { tags: ["ad-convert", "ad-source"], reason: "物攻轉換放大" },
  { tags: ["ad-convert", "ad-percent"], reason: "物攻轉換放大" },
  { tags: ["adaptive-percent", "ap-source"], reason: "百分比放大適性之力" },
  { tags: ["adaptive-percent", "ad-source"], reason: "百分比放大適性之力" },
  { tags: ["hp-percent", "hp-source"], reason: "百分比放大生命" },
  { tags: ["hp-payoff", "hp-source"], reason: "生命轉成傷害或護盾" },
  { tags: ["hp-payoff", "hp-percent"], reason: "生命轉成傷害或護盾" },
  { tags: ["resist-percent", "resist-source"], reason: "百分比放大雙抗" },
  { tags: ["resist-payoff", "resist-source"], reason: "雙抗轉成治療護盾" },
  { tags: ["resist-payoff", "resist-percent"], reason: "雙抗轉成治療護盾" },
  { tags: ["ms-source", "ms-payoff"], reason: "跑速轉成傷害或攻速" },
  { tags: ["heal-power", "heal-payoff"], reason: "治療護盾越強觸發越大" },
  { tags: ["mana-spend", "mana-payoff"], reason: "魔力消耗加倍轉護盾" },
  { tags: ["dot-source", "dot-payoff"], reason: "燃燒縮短冷卻" },
  { tags: ["dash-haste", "dash-payoff"], reason: "位移越多觸發越多" },
  { tags: ["snowball-haste", "snowball-payoff"], reason: "雪球冷卻越短觸發越多" },
  { tags: ["aug-amp", "aug-damage"], reason: "增幅裝置傷害放大" },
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
