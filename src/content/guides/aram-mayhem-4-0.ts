import type { Guide, GuideTranslation } from "@/lib/guides/catalog";

/**
 * "ARAM Mayhem 4.0" / 海鬥4.0: the release Riot calls Journey to Stardom
 * (patch 26.21), in every language (owner request 2026-11-13: the mode is now
 * nicknamed 4.0, other languages need their own names for it).
 *
 * Why a page: on 2026-11-13 Google suggested "aram mayhem 4.0", "4.0 release
 * date" and "海克斯大亂鬥 4.0", and no statistics site was on page one for
 * 海斗4.0, 星途璀璨 大混戰, 스타덤을 향한 여정 증강 or "Journey to Stardom
 * augments" (Mini, /Users/Shared/wasfun-market-2026-11-13/round2/).
 *
 * Every fact is Riot's 26.21 and 26.22 notes as stored in
 * public/data/patch-notes.json (modeNotes.mayhem: 8 headliners, 35 new
 * augments by rarity, 13 removed, the release's name in each language's lead,
 * notes published 2026-10-20); guides.test.ts pins the lists and names to that
 * file while 26.21 is still in it. The release has no Riot name in the zh-CN
 * and tr notes, so those two say only what players call it. "4.0" itself is a
 * community name (en: competitor articles; zh: news.qq.com, Bilibili), never
 * presented as Riot's. Salvation, Tickle Monster and Bouncing Bees follow the
 * 26.22 guide: listed in 26.21, obtainable from 26.22. No win rates.
 */

export const RELEASE_4_0 = {
  patch: "26.21",
  silver: [
    "blue-barrier",
    "flow-of-spirit",
    "fruitify",
    "gift-of-the-drowned",
    "hands-off-the-talent",
    "lich-brain",
    "lonely-warrior",
    "no-mana-no-problem",
    "sound-barrier",
    "ultimate-recursion",
  ],
  gold: [
    "arcane-axiom",
    "armored-impact",
    "bees",
    "brass-blast",
    "crimson-cobalt",
    "double-time",
    "enchanting-butterflies",
    "get-jinxed",
    "heavy-is-the-crown",
    "jeweled-bracelet",
    "recoil",
    "salvation",
    "sap-magic",
    "still-here",
    "takeem-down-down-down",
    "the-boom-and-the-bass",
    "tickle-monster",
    "upgrade-stormsurge",
    "weapon-of-destiny",
  ],
  prismatic: ["big-shot", "bouncing-bees", "group-hug", "mosh-monster", "third-times-the-harm", "totentanz"],
  removed: [
    "combusting-interest",
    "crit-n-cast",
    "critical-missile",
    "dimension-shift",
    "dropbear",
    "dropkick",
    "fan-the-hammer",
    "hide-on-bush",
    "high-roller",
    "our-healing",
    "poro-stampede",
    "spiritual-purification",
    "ult-bot",
  ],
  /** Riot's name for the release, as each language's 26.21 notes spell it. */
  names: {
    en: "Journey to Stardom",
    "zh-TW": "星途璀璨",
    ja: "スターダムへの道",
    ko: "스타덤을 향한 여정",
    es: "Camino al Estrellato",
    "pt-BR": "Jornada ao Estrelato",
    de: "Der Weg zum Ruhm",
    fr: "Voyage vers la célébrité",
    ru: "Путь к славе",
    vi: "Hành Trình Đến Với Danh Vọng",
    // the notes decline it ("w … Drodze do Sławy"); the page's title uses the nominative
    pl: "Drodze do Sławy",
  },
} as const;

type Copy = {
  title: string;
  description: string;
  intro: string;
  whatHeading: string;
  what: string;
  whenHeading: string;
  when: string;
  headlinersHeading: string;
  headliners: string;
  newHeading: string;
  newLead: string;
  silver: string;
  gold: string;
  prismatic: string;
  late: string;
  removedHeading: string;
  removedLead: string;
  afterHeading: string;
  after: string;
  nextHeading: string;
  next: [tierList: string, augments: string, champions: string, pick: string];
};

const list = (slugs: readonly string[]) => slugs.map((slug) => `- {{augment:${slug}}}`).join("\n");

function translation(c: Copy): GuideTranslation {
  return {
    title: c.title,
    description: c.description,
    body: `
${c.intro}

## ${c.whatHeading}

${c.what}

## ${c.whenHeading}

${c.when}

## ${c.headlinersHeading}

${c.headliners}

## ${c.newHeading}

${c.newLead}

### ${c.silver}

${list(RELEASE_4_0.silver)}

### ${c.gold}

${list(RELEASE_4_0.gold)}

### ${c.prismatic}

${list(RELEASE_4_0.prismatic)}

> ${c.late}

## ${c.removedHeading}

${c.removedLead}

${list(RELEASE_4_0.removed)}

## ${c.afterHeading}

${c.after}

## ${c.nextHeading}

- [${c.next[0]}](/tier-list)
- [${c.next[1]}](/augments)
- [${c.next[2]}](/champions)
- [${c.next[3]}](/pick)
`,
  };
}

const LATE = "{{augment:salvation}}, {{augment:tickle-monster}}, {{augment:bouncing-bees}}";
const AFTER = "{{augment:rise}}, {{augment:one-hit-wonder}}";

export const aramMayhem40: Guide = {
  slug: "aram-mayhem-4-0",
  published: "2026-11-13",
  patch: "26.22",
  translations: {
    en: translation({
      title: "ARAM Mayhem 4.0 (Journey to Stardom): Headliners, all 35 new augments, release date",
      description:
        "ARAM Mayhem 4.0 is the Journey to Stardom release from patch 26.21: what Headliners are, all 35 new augments by rarity, the 13 removed ones and what 26.22 added.",
      intro:
        "ARAM Mayhem 4.0 is the name players use for **Journey to Stardom**, the ARAM: Mayhem release that came with patch 26.21. Riot's notes for it list 8 Headliners, 35 new augments and 13 removed augments. Every augment below links to its own page with the effect, its tier and the champions that use it best.",
      whatHeading: "What is ARAM Mayhem 4.0?",
      what: "\"4.0\" is the community's name for the release; Riot's own name is Journey to Stardom. Two things changed with it: every game now has a Headliner, and the augment pool was reworked, with 35 augments added and 13 taken out.",
      whenHeading: "When did ARAM Mayhem 4.0 come out?",
      when: "With patch 26.21. Riot published the 26.21 patch notes on October 20, 2026.",
      headlinersHeading: "What is a Headliner?",
      headliners:
        "Each game features one Headliner, a band whose rule applies to that whole game. Riot's notes name eight, among them K/DA, HEARTSTEEL, True Damage and Pentakill. [Every Headliner and its rule](/headliners) is on one page, in Riot's own words.",
      newHeading: "All 35 new augments in Journey to Stardom",
      newLead: "Riot's 26.21 notes list 35 new augments: 10 Silver, 19 Gold and 6 Prismatic.",
      silver: "Silver (10)",
      gold: "Gold (19)",
      prismatic: "Prismatic (6)",
      late: `${LATE} are in the 26.21 list but could only be picked from patch 26.22.`,
      removedHeading: "Which augments did 4.0 remove?",
      removedLead: "Riot's 26.21 notes list 13 augments as removed:",
      afterHeading: "What changed after launch?",
      after: `Patch 26.22 added two more augments, ${AFTER}, lowered the power of some of the new ones and buffed some survivability augments. [Patch notes](/patch-notes) lists every change by patch.`,
      nextHeading: "Where to go next",
      next: ["Augment tier list", "All augments", "Champion tier list", "Pick screen: which augment to take"],
    }),
    "zh-TW": translation({
      title: "海鬥4.0（海克斯大亂鬥4.0）是什麼？星途璀璨的主秀英雄與 35 個新增幅裝置",
      description:
        "海鬥4.0 就是隨機單中：大混戰 26.21 版本的「星途璀璨」：主秀英雄是什麼、35 個新增幅裝置依稀有度全列、13 個被移除的增幅裝置，以及 26.22 又加了什麼。",
      intro:
        "海鬥4.0（海克斯大亂鬥4.0）是玩家對**星途璀璨**的稱呼，也就是隨機單中：大混戰在 26.21 版本推出的新內容。Riot 的版本公告列出 8 個主秀英雄、35 個新增幅裝置，以及 13 個被移除的增幅裝置。下面每個增幅裝置都連到自己的頁面，可以看效果、強度評級和最適合的英雄。",
      whatHeading: "海鬥4.0 是什麼？",
      what: "「4.0」是玩家社群的叫法，Riot 的正式名稱是「星途璀璨」。這次改了兩件事：每場對戰都會有一位主秀英雄；增幅裝置池大改，新增 35 個、移除 13 個。",
      whenHeading: "海鬥4.0 什麼時候上線？",
      when: "隨 26.21 版本上線。Riot 在 2026 年 10 月 20 日公布 26.21 版本更新公告。",
      headlinersHeading: "主秀英雄是什麼？",
      headliners:
        "每場對戰會有一位主秀英雄，也就是一個樂團，它的規則整場都有效。Riot 的公告列了八個，包括 K/DA、心鋼之聲、True Damage 和殺五社。[每個主秀英雄與它的規則](/headliners)都整理在同一頁，用的是 Riot 的原文。",
      newHeading: "星途璀璨的 35 個新增幅裝置",
      newLead: "Riot 的 26.21 公告列出 35 個新增幅裝置：銀色 10 個、金色 19 個、稜彩 6 個。",
      silver: "銀色（10 個）",
      gold: "金色（19 個）",
      prismatic: "稜彩（6 個）",
      late: `${LATE} 列在 26.21 的名單裡，但要到 26.22 版本才選得到。`,
      removedHeading: "海鬥4.0 移除了哪些增幅裝置？",
      removedLead: "Riot 的 26.21 公告列出 13 個被移除的增幅裝置：",
      afterHeading: "上線之後又改了什麼？",
      after: `26.22 版本再加入兩個增幅裝置：${AFTER}，並削弱部分新增幅裝置、增強部分生存型增幅裝置。[版本更新](/patch-notes)頁面依版本列出每一項改動。`,
      nextHeading: "接下來看什麼",
      next: ["增幅裝置強度榜", "所有增幅裝置", "英雄強度榜", "選擇畫面：該拿哪個增幅裝置"],
    }),
    "zh-CN": translation({
      title: "海斗4.0（海克斯大乱斗4.0）更新了什么：赛季之星与 35 个新强化符文",
      description:
        "海斗4.0 是海克斯大乱斗 26.21 版本的大更新：赛季之星是什么、35 个新强化符文按品质全部列出、13 个被移除的符文，以及 26.22 又加了什么。",
      intro:
        "海斗4.0（海克斯大乱斗4.0）是玩家对海克斯大乱斗 26.21 版本大更新的称呼。Riot 的版本公告列出 8 位赛季之星、35 个新强化符文，以及 13 个被移除的强化符文。下面每个强化符文都链接到自己的页面，可以看效果、强度评级和最适合的英雄。",
      whatHeading: "海斗4.0 是什么？",
      what: "“4.0”是玩家社区的叫法，不是官方名称。这次改了两件事：每局对战都会有一位赛季之星；强化符文池大改，新增 35 个、移除 13 个。",
      whenHeading: "海斗4.0 什么时候上线？",
      when: "随 26.21 版本上线。Riot 在 2026 年 10 月 20 日发布 26.21 版本更新公告。",
      headlinersHeading: "赛季之星是什么？",
      headliners:
        "每局对战会有一位赛季之星，也就是一支乐队，它的规则整局有效。Riot 的公告列了八个，包括 K/DA、心之钢、真实伤害和五杀乐队。[每位赛季之星与它的规则](/headliners)都整理在同一页，用的是 Riot 的原文。",
      newHeading: "海斗4.0 的 35 个新强化符文",
      newLead: "Riot 的 26.21 公告列出 35 个新强化符文：银色 10 个、金色 19 个、棱彩 6 个。",
      silver: "银色（10 个）",
      gold: "金色（19 个）",
      prismatic: "棱彩（6 个）",
      late: `${LATE} 列在 26.21 的名单里，但要到 26.22 版本才选得到。`,
      removedHeading: "海斗4.0 移除了哪些强化符文？",
      removedLead: "Riot 的 26.21 公告列出 13 个被移除的强化符文：",
      afterHeading: "上线之后又改了什么？",
      after: `26.22 版本再加入两个强化符文：${AFTER}，并削弱部分新符文、增强部分生存型符文。[版本更新](/patch-notes)页面按版本列出每一项改动。`,
      nextHeading: "接下来看什么",
      next: ["强化符文强度榜", "所有强化符文", "英雄强度榜", "选择界面：该拿哪个强化符文"],
    }),
    ja: translation({
      title: "メイヘム「スターダムへの道」(4.0)：ヘッドライナーと新オーグメント35個",
      description:
        "パッチ26.21のランダムミッド：メイヘム「スターダムへの道」まとめ。ヘッドライナーとは何か、新オーグメント35個をレアリティ別に、削除された13個、26.22の追加分。",
      intro:
        "**スターダムへの道**は、パッチ26.21で登場したランダムミッド：メイヘムの新バージョンで、海外では「4.0」とも呼ばれています。Riotのパッチノートには、ヘッドライナー8組、新オーグメント35個、削除されたオーグメント13個が載っています。下の各オーグメントは個別ページにリンクしていて、効果・ティア・相性の良いチャンピオンを確認できます。",
      whatHeading: "「スターダムへの道」(4.0) とは？",
      what: "「4.0」はプレイヤーの間での呼び名で、Riotの正式名称は「スターダムへの道」です。変更点は2つ。毎試合ヘッドライナーが1組登場するようになり、オーグメントの顔ぶれが入れ替わりました（35個追加、13個削除）。",
      whenHeading: "いつ実装された？",
      when: "パッチ26.21で実装されました。Riotは2026年10月20日に26.21のパッチノートを公開しています。",
      headlinersHeading: "ヘッドライナーとは？",
      headliners:
        "毎試合1組のヘッドライナー（バンド）が登場し、そのルールが試合全体に適用されます。Riotのパッチノートには8組が載っていて、K/DA、Heartsteel、True Damage、Pentakillなどがいます。[全ヘッドライナーとルール](/headliners)は1ページにまとめてあり、Riotの原文のまま掲載しています。",
      newHeading: "「スターダムへの道」の新オーグメント35個",
      newLead: "26.21のパッチノートに載っている新オーグメントは35個：シルバー10個、ゴールド19個、プリズマティック6個です。",
      silver: "シルバー（10個）",
      gold: "ゴールド（19個）",
      prismatic: "プリズマティック（6個）",
      late: `${LATE} の3つは26.21の一覧に載っていますが、選べるようになったのはパッチ26.22からです。`,
      removedHeading: "削除されたオーグメントは？",
      removedLead: "26.21のパッチノートで削除とされたオーグメントは13個です：",
      afterHeading: "実装後の変更は？",
      after: `パッチ26.22でオーグメントが2個追加されました：${AFTER}。あわせて新オーグメントの一部が弱体化され、耐久系オーグメントの一部が強化されています。[パッチノート](/patch-notes)でパッチごとの変更をすべて確認できます。`,
      nextHeading: "次に見るページ",
      next: ["オーグメント ティアリスト", "オーグメント一覧", "チャンピオン ティアリスト", "選択画面：どのオーグメントを取るか"],
    }),
    ko: translation({
      title: "아수라장 '스타덤을 향한 여정'(4.0): 헤드라이너와 신규 증강 35개",
      description:
        "26.21 패치의 칼바람 아수라장 '스타덤을 향한 여정' 정리: 헤드라이너란 무엇인지, 신규 증강 35개 등급별 목록, 삭제된 증강 13개, 26.22 추가분.",
      intro:
        "**스타덤을 향한 여정**은 26.21 패치로 출시된 무작위 총력전: 아수라장(칼바람 아수라장)의 새 버전이며, 해외에서는 '4.0'이라고도 부릅니다. Riot 패치 노트에는 헤드라이너 8팀, 신규 증강 35개, 삭제된 증강 13개가 실려 있습니다. 아래 증강은 모두 개별 페이지로 연결되며, 효과와 티어, 잘 맞는 챔피언을 볼 수 있습니다.",
      whatHeading: "'스타덤을 향한 여정'(4.0)이란?",
      what: "'4.0'은 플레이어들이 부르는 이름이고, Riot의 공식 명칭은 '스타덤을 향한 여정'입니다. 바뀐 점은 두 가지입니다. 게임마다 헤드라이너가 한 팀 등장하고, 증강 목록이 개편되어 35개가 추가되고 13개가 삭제되었습니다.",
      whenHeading: "언제 출시됐나요?",
      when: "26.21 패치와 함께 출시됐습니다. Riot은 2026년 10월 20일에 26.21 패치 노트를 공개했습니다.",
      headlinersHeading: "헤드라이너란?",
      headliners:
        "게임마다 헤드라이너(밴드) 한 팀이 등장하고, 그 규칙이 게임 전체에 적용됩니다. Riot 패치 노트에는 8팀이 실려 있으며 K/DA, HEARTSTEEL, True Damage, 펜타킬 등이 있습니다. [모든 헤드라이너와 규칙](/headliners)을 Riot 원문 그대로 한 페이지에 정리했습니다.",
      newHeading: "'스타덤을 향한 여정' 신규 증강 35개",
      newLead: "26.21 패치 노트에 실린 신규 증강은 35개입니다: 실버 10개, 골드 19개, 프리즈매틱 6개.",
      silver: "실버 (10개)",
      gold: "골드 (19개)",
      prismatic: "프리즈매틱 (6개)",
      late: `${LATE} 세 증강은 26.21 목록에 있지만 26.22 패치부터 선택할 수 있었습니다.`,
      removedHeading: "삭제된 증강은?",
      removedLead: "26.21 패치 노트에서 삭제된 것으로 표기된 증강은 13개입니다:",
      afterHeading: "출시 후 바뀐 점은?",
      after: `26.22 패치에서 증강 2개가 추가됐습니다: ${AFTER}. 새로 나온 일부 증강은 하향되고 일부 생존 증강은 상향됐습니다. [패치 노트](/patch-notes)에서 패치별 변경 사항을 모두 볼 수 있습니다.`,
      nextHeading: "다음에 볼 페이지",
      next: ["증강 티어 리스트", "증강 목록", "챔피언 티어 리스트", "선택 화면: 어떤 증강을 고를까"],
    }),
    es: translation({
      title: "ARAM: Caos «Camino al Estrellato» (ARAM Mayhem 4.0): Artistas Principales y 35 aumentos nuevos",
      description:
        "Camino al Estrellato, la versión de ARAM: Caos del parche 26.21: qué son los Artistas Principales, los 35 aumentos nuevos por rareza, los 13 eliminados y lo que añadió el 26.22.",
      intro:
        "**Camino al Estrellato** es la versión de ARAM: Caos que llegó con el parche 26.21; muchos jugadores la llaman ARAM Mayhem 4.0. Las notas de Riot enumeran 8 Artistas Principales, 35 aumentos nuevos y 13 aumentos eliminados. Cada aumento de abajo enlaza a su página, con el efecto, su nivel y los campeones que mejor lo usan.",
      whatHeading: "¿Qué es Camino al Estrellato (4.0)?",
      what: "«4.0» es el nombre que le da la comunidad; el nombre de Riot es Camino al Estrellato. Cambiaron dos cosas: cada partida tiene ahora un Artista Principal, y la lista de aumentos se renovó, con 35 añadidos y 13 retirados.",
      whenHeading: "¿Cuándo salió?",
      when: "Con el parche 26.21. Riot publicó las notas del parche 26.21 el 20 de octubre de 2026.",
      headlinersHeading: "¿Qué es un Artista Principal?",
      headliners:
        "En cada partida actúa un Artista Principal, una banda cuya regla se aplica a toda la partida. Las notas de Riot nombran ocho, entre ellos K/DA, HEARTSTEEL, True Damage y Pentakill. [Cada Artista Principal y su regla](/headliners) está en una sola página, con las palabras de Riot.",
      newHeading: "Los 35 aumentos nuevos de Camino al Estrellato",
      newLead: "Las notas del 26.21 enumeran 35 aumentos nuevos: 10 de Plata, 19 de Oro y 6 Prismáticos.",
      silver: "Plata (10)",
      gold: "Oro (19)",
      prismatic: "Prismático (6)",
      late: `${LATE} figuran en la lista del 26.21, pero solo se pudieron elegir a partir del parche 26.22.`,
      removedHeading: "¿Qué aumentos se eliminaron?",
      removedLead: "Las notas del 26.21 dan por eliminados 13 aumentos:",
      afterHeading: "¿Qué cambió después del lanzamiento?",
      after: `El parche 26.22 añadió dos aumentos más, ${AFTER}, redujo el poder de algunos de los nuevos y mejoró ciertos aumentos de supervivencia. [Notas del parche](/patch-notes) recoge cada cambio por parche.`,
      nextHeading: "Qué ver después",
      next: ["Tier list de aumentos", "Todos los aumentos", "Tier list de campeones", "Pantalla de elección: qué aumento tomar"],
    }),
    "pt-BR": translation({
      title: "ARAM: Desordem “Jornada ao Estrelato” (ARAM Mayhem 4.0): Headliners e 35 Aprimoramentos novos",
      description:
        "Jornada ao Estrelato, o lançamento do ARAM: Desordem na atualização 26.21: o que são os Headliners, os 35 Aprimoramentos novos por raridade, os 13 removidos e o que a 26.22 trouxe.",
      intro:
        "**Jornada ao Estrelato** é o lançamento do ARAM: Desordem que chegou com a atualização 26.21; muitos jogadores chamam de ARAM Mayhem 4.0. As notas da Riot listam 8 Headliners, 35 Aprimoramentos novos e 13 Aprimoramentos removidos. Cada Aprimoramento abaixo leva à própria página, com o efeito, o tier e os campeões que melhor o usam.",
      whatHeading: "O que é a Jornada ao Estrelato (4.0)?",
      what: "“4.0” é o nome dado pela comunidade; o nome da Riot é Jornada ao Estrelato. Duas coisas mudaram: toda partida agora tem um Headliner, e a lista de Aprimoramentos foi renovada, com 35 adicionados e 13 retirados.",
      whenHeading: "Quando foi lançada?",
      when: "Com a atualização 26.21. A Riot publicou as notas da atualização 26.21 em 20 de outubro de 2026.",
      headlinersHeading: "O que é um Headliner?",
      headliners:
        "Cada partida tem um Headliner, uma banda cuja regra vale para a partida inteira. As notas da Riot citam oito, entre eles K/DA, HEARTSTEEL, True Damage e Pentakill. [Cada Headliner e sua regra](/headliners) está em uma só página, nas palavras da Riot.",
      newHeading: "Os 35 Aprimoramentos novos da Jornada ao Estrelato",
      newLead: "As notas da 26.21 listam 35 Aprimoramentos novos: 10 de Prata, 19 de Ouro e 6 Prismáticos.",
      silver: "Prata (10)",
      gold: "Ouro (19)",
      prismatic: "Prismático (6)",
      late: `${LATE} estão na lista da 26.21, mas só puderam ser escolhidos a partir da atualização 26.22.`,
      removedHeading: "Quais Aprimoramentos foram removidos?",
      removedLead: "As notas da 26.21 listam 13 Aprimoramentos como removidos:",
      afterHeading: "O que mudou depois do lançamento?",
      after: `A atualização 26.22 adicionou mais dois Aprimoramentos, ${AFTER}, enfraqueceu alguns dos novos e fortaleceu alguns de sobrevivência. [Notas de atualização](/patch-notes) lista cada mudança por atualização.`,
      nextHeading: "O que ver em seguida",
      next: ["Tier list de Aprimoramentos", "Todos os Aprimoramentos", "Tier list de campeões", "Tela de escolha: qual Aprimoramento pegar"],
    }),
    de: translation({
      title: "ARAM: Chaos „Der Weg zum Ruhm“ (ARAM Mayhem 4.0): Headliner und alle 35 neuen Augmentierungen",
      description:
        "Der Weg zum Ruhm, die ARAM: Chaos-Version aus Patch 26.21: was Headliner sind, alle 35 neuen Augmentierungen nach Seltenheit, die 13 entfernten und was 26.22 ergänzt hat.",
      intro:
        "**Der Weg zum Ruhm** ist die ARAM: Chaos-Version, die mit Patch 26.21 erschienen ist; viele Spieler nennen sie ARAM Mayhem 4.0. Riots Patchnotes führen 8 Headliner, 35 neue Augmentierungen und 13 entfernte Augmentierungen auf. Jede Augmentierung unten verlinkt auf ihre eigene Seite mit Effekt, Tier und den Champions, die sie am besten nutzen.",
      whatHeading: "Was ist Der Weg zum Ruhm (4.0)?",
      what: "„4.0“ ist der Name aus der Community; Riots eigener Name ist „Der Weg zum Ruhm“. Zwei Dinge haben sich geändert: Jedes Spiel hat jetzt einen Headliner, und die Auswahl an Augmentierungen wurde überarbeitet, mit 35 neuen und 13 entfernten.",
      whenHeading: "Wann ist die Version erschienen?",
      when: "Mit Patch 26.21. Riot hat die Patchnotes zu 26.21 am 20. Oktober 2026 veröffentlicht.",
      headlinersHeading: "Was ist ein Headliner?",
      headliners:
        "In jedem Spiel tritt ein Headliner auf, eine Band, deren Regel für das ganze Spiel gilt. Riots Patchnotes nennen acht, darunter K/DA, HEARTSTEEL, True Damage und Pentakill. [Jeder Headliner und seine Regel](/headliners) steht auf einer Seite, in Riots eigenen Worten.",
      newHeading: "Alle 35 neuen Augmentierungen in Der Weg zum Ruhm",
      newLead: "Die Patchnotes zu 26.21 führen 35 neue Augmentierungen auf: 10 in Silber, 19 in Gold und 6 prismatische.",
      silver: "Silber (10)",
      gold: "Gold (19)",
      prismatic: "Prismatisch (6)",
      late: `${LATE} stehen in der Liste von 26.21, waren aber erst ab Patch 26.22 wählbar.`,
      removedHeading: "Welche Augmentierungen wurden entfernt?",
      removedLead: "Die Patchnotes zu 26.21 führen 13 Augmentierungen als entfernt auf:",
      afterHeading: "Was hat sich nach dem Start geändert?",
      after: `Patch 26.22 hat zwei weitere Augmentierungen ergänzt, ${AFTER}, einige der neuen abgeschwächt und einige Augmentierungen für Überlebensfähigkeit gestärkt. [Patchnotes](/patch-notes) listet jede Änderung pro Patch.`,
      nextHeading: "Wie es weitergeht",
      next: ["Tierliste der Augmentierungen", "Alle Augmentierungen", "Tierliste der Champions", "Auswahlbildschirm: welche Augmentierung nehmen"],
    }),
    fr: translation({
      title: "ARAM : Chaos « Voyage vers la célébrité » (ARAM Mayhem 4.0) : têtes d'affiche et 35 nouveaux augments",
      description:
        "Voyage vers la célébrité, la version d'ARAM : Chaos du patch 26.21 : ce que sont les têtes d'affiche, les 35 nouveaux augments par rareté, les 13 retirés et les ajouts du 26.22.",
      intro:
        "**Voyage vers la célébrité** est la version d'ARAM : Chaos arrivée avec le patch 26.21 ; beaucoup de joueurs l'appellent ARAM Mayhem 4.0. Les notes de Riot recensent 8 têtes d'affiche, 35 nouveaux augments et 13 augments retirés. Chaque augment ci-dessous renvoie à sa page, avec son effet, son tier et les champions qui l'utilisent le mieux.",
      whatHeading: "Qu'est-ce que Voyage vers la célébrité (4.0) ?",
      what: "« 4.0 » est le nom donné par la communauté ; le nom de Riot est Voyage vers la célébrité. Deux choses ont changé : chaque partie a désormais une tête d'affiche, et la liste des augments a été revue, avec 35 ajouts et 13 retraits.",
      whenHeading: "Quand est-elle sortie ?",
      when: "Avec le patch 26.21. Riot a publié les notes du patch 26.21 le 20 octobre 2026.",
      headlinersHeading: "Qu'est-ce qu'une tête d'affiche ?",
      headliners:
        "Chaque partie met en scène une tête d'affiche, un groupe dont la règle s'applique à toute la partie. Les notes de Riot en nomment huit, dont K/DA, HEARTSTEEL, True Damage et Pentakill. [Chaque tête d'affiche et sa règle](/headliners) figure sur une seule page, dans les mots de Riot.",
      newHeading: "Les 35 nouveaux augments de Voyage vers la célébrité",
      newLead: "Les notes du 26.21 recensent 35 nouveaux augments : 10 Argent, 19 Or et 6 Prismatiques.",
      silver: "Argent (10)",
      gold: "Or (19)",
      prismatic: "Prismatique (6)",
      late: `${LATE} figurent dans la liste du 26.21, mais n'ont pu être choisis qu'à partir du patch 26.22.`,
      removedHeading: "Quels augments ont été retirés ?",
      removedLead: "Les notes du 26.21 indiquent 13 augments retirés :",
      afterHeading: "Qu'est-ce qui a changé après la sortie ?",
      after: `Le patch 26.22 a ajouté deux augments de plus, ${AFTER}, affaibli certains des nouveaux et renforcé certains augments de survie. [Notes de patch](/patch-notes) liste chaque changement par patch.`,
      nextHeading: "À voir ensuite",
      next: ["Tier list des augments", "Tous les augments", "Tier list des champions", "Écran de choix : quel augment prendre"],
    }),
    ru: translation({
      title: "ARAM: Хаос «Путь к славе» (4.0): хэдлайнеры и 35 новых аугментаций",
      description:
        "«Путь к славе» — выпуск ARAM: Хаос из патча 26.21: кто такие хэдлайнеры, все 35 новых аугментаций по редкости, 13 удалённых и что добавил патч 26.22.",
      intro:
        "**«Путь к славе»** — выпуск ARAM: Хаос, вышедший с патчем 26.21; игроки часто называют его «4.0». В описании патча от Riot перечислены 8 хэдлайнеров, 35 новых аугментаций и 13 удалённых аугментаций. Каждая аугментация ниже ведёт на свою страницу с эффектом, тиром и чемпионами, которым она подходит лучше всего.",
      whatHeading: "Что такое «Путь к славе» (4.0)?",
      what: "«4.0» — название, которое дало сообщество; у Riot выпуск называется «Путь к славе». Изменились две вещи: в каждом матче теперь есть хэдлайнер, а набор аугментаций переработан — 35 добавлено, 13 убрано.",
      whenHeading: "Когда вышел выпуск?",
      when: "Вместе с патчем 26.21. Riot опубликовала описание патча 26.21 20 октября 2026 года.",
      headlinersHeading: "Кто такой хэдлайнер?",
      headliners:
        "В каждом матче выступает один хэдлайнер — группа, правило которой действует весь матч. В описании патча от Riot названы восемь, среди них K/DA, HEARTSTEEL, True Damage и Pentakill. [Все хэдлайнеры и их правила](/headliners) собраны на одной странице, словами самой Riot.",
      newHeading: "Все 35 новых аугментаций «Пути к славе»",
      newLead: "В описании патча 26.21 перечислены 35 новых аугментаций: 10 серебряных, 19 золотых и 6 призматических.",
      silver: "Серебряные (10)",
      gold: "Золотые (19)",
      prismatic: "Призматические (6)",
      late: `${LATE} есть в списке 26.21, но выбрать их стало можно только с патча 26.22.`,
      removedHeading: "Какие аугментации удалили?",
      removedLead: "В описании патча 26.21 как удалённые указаны 13 аугментаций:",
      afterHeading: "Что изменилось после выхода?",
      after: `Патч 26.22 добавил ещё две аугментации, ${AFTER}, ослабил часть новых и улучшил часть аугментаций на выживаемость. На странице [Описания патчей](/patch-notes) перечислены все изменения по патчам.`,
      nextHeading: "Что посмотреть дальше",
      next: ["Тир-лист аугментаций", "Все аугментации", "Тир-лист чемпионов", "Экран выбора: какую аугментацию взять"],
    }),
    vi: translation({
      title: "ARAM Hỗn Loạn “Hành Trình Đến Với Danh Vọng” (ARAM Mayhem 4.0): Nghệ Sĩ Chính và 35 Lõi Nâng Cấp mới",
      description:
        "Hành Trình Đến Với Danh Vọng, bản ARAM Hỗn Loạn của phiên bản 26.21: Nghệ Sĩ Chính là gì, 35 Lõi Nâng Cấp mới theo độ hiếm, 13 lõi bị loại bỏ và phần bổ sung của 26.22.",
      intro:
        "**Hành Trình Đến Với Danh Vọng** là bản ARAM Hỗn Loạn ra mắt cùng phiên bản 26.21; nhiều người chơi gọi nó là ARAM Mayhem 4.0. Ghi chú của Riot liệt kê 8 Nghệ Sĩ Chính, 35 Lõi Nâng Cấp mới và 13 Lõi Nâng Cấp bị loại bỏ. Mỗi Lõi Nâng Cấp bên dưới dẫn tới trang riêng của nó, có tác dụng, bậc và những tướng dùng nó tốt nhất.",
      whatHeading: "Hành Trình Đến Với Danh Vọng (4.0) là gì?",
      what: "“4.0” là tên cộng đồng đặt; tên của Riot là Hành Trình Đến Với Danh Vọng. Có hai thay đổi: mỗi trận giờ có một Nghệ Sĩ Chính, và danh sách Lõi Nâng Cấp được làm mới, thêm 35 lõi và bỏ 13 lõi.",
      whenHeading: "Ra mắt khi nào?",
      when: "Cùng phiên bản 26.21. Riot công bố ghi chú phiên bản 26.21 vào ngày 20 tháng 10 năm 2026.",
      headlinersHeading: "Nghệ Sĩ Chính là gì?",
      headliners:
        "Mỗi trận có một Nghệ Sĩ Chính, một ban nhạc có luật áp dụng cho cả trận. Ghi chú của Riot nêu tám cái tên, trong đó có K/DA, HEARTSTEEL, True Damage và Pentakill. [Mọi Nghệ Sĩ Chính và luật của nó](/headliners) nằm trên một trang, theo đúng lời của Riot.",
      newHeading: "35 Lõi Nâng Cấp mới của Hành Trình Đến Với Danh Vọng",
      newLead: "Ghi chú phiên bản 26.21 liệt kê 35 Lõi Nâng Cấp mới: 10 Bạc, 19 Vàng và 6 Kim Cương.",
      silver: "Bạc (10)",
      gold: "Vàng (19)",
      prismatic: "Kim Cương (6)",
      late: `${LATE} có trong danh sách 26.21 nhưng chỉ chọn được từ phiên bản 26.22.`,
      removedHeading: "Những Lõi Nâng Cấp nào bị loại bỏ?",
      removedLead: "Ghi chú phiên bản 26.21 ghi 13 Lõi Nâng Cấp bị loại bỏ:",
      afterHeading: "Sau khi ra mắt có gì thay đổi?",
      after: `Phiên bản 26.22 thêm hai Lõi Nâng Cấp nữa, ${AFTER}, giảm sức mạnh một số lõi mới và tăng sức mạnh một số lõi sinh tồn. Trang [Ghi chú phiên bản](/patch-notes) liệt kê mọi thay đổi theo từng phiên bản.`,
      nextHeading: "Xem tiếp",
      next: ["Bảng xếp hạng Lõi Nâng Cấp", "Tất cả Lõi Nâng Cấp", "Bảng xếp hạng tướng", "Màn hình chọn: nên lấy Lõi Nâng Cấp nào"],
    }),
    tr: translation({
      title: "ARAM: Şamata (ARAM Mayhem) 4.0: assolistler ve 35 yeni eklenti",
      description:
        "ARAM: Şamata'nın 26.21 yamasıyla gelen büyük güncellemesi: assolistler nedir, nadirliğe göre 35 yeni eklentinin tamamı, kaldırılan 13 eklenti ve 26.22'nin ekledikleri.",
      intro:
        "Oyuncuların “4.0” dediği güncelleme, ARAM: Şamata'nın 26.21 yamasıyla gelen büyük sürümüdür. Riot'un yama notlarında 8 assolist, 35 yeni eklenti ve kaldırılan 13 eklenti listelenir. Aşağıdaki her eklenti kendi sayfasına bağlanır; orada etkisini, kademesini ve onu en iyi kullanan şampiyonları görürsün.",
      whatHeading: "ARAM: Şamata 4.0 nedir?",
      what: "“4.0” topluluğun verdiği addır, resmî bir ad değildir. İki şey değişti: artık her maçta bir assolist var ve eklenti havuzu yenilendi; 35 eklenti eklendi, 13 eklenti kaldırıldı.",
      whenHeading: "Ne zaman çıktı?",
      when: "26.21 yamasıyla. Riot, 26.21 yama notlarını 20 Ekim 2026'da yayımladı.",
      headlinersHeading: "Assolist nedir?",
      headliners:
        "Her maçta bir assolist, yani bir grup sahne alır ve kuralı tüm maç boyunca geçerlidir. Riot'un yama notlarında sekiz tanesi sayılır; aralarında K/DA, HEARTSTEEL, True Damage ve Pentakill var. [Her assolist ve kuralı](/headliners) tek sayfada, Riot'un kendi sözleriyle duruyor.",
      newHeading: "4.0 ile gelen 35 yeni eklenti",
      newLead: "26.21 yama notlarında 35 yeni eklenti listelenir: 10 Gümüş, 19 Altın ve 6 Prizmatik.",
      silver: "Gümüş (10)",
      gold: "Altın (19)",
      prismatic: "Prizmatik (6)",
      late: `${LATE} 26.21 listesinde yer alır, ama ancak 26.22 yamasından itibaren seçilebildi.`,
      removedHeading: "Hangi eklentiler kaldırıldı?",
      removedLead: "26.21 yama notlarında kaldırıldığı belirtilen 13 eklenti:",
      afterHeading: "Çıkıştan sonra ne değişti?",
      after: `26.22 yaması iki eklenti daha ekledi, ${AFTER}; yeni eklentilerin bir kısmını zayıflattı, bazı hayatta kalma eklentilerini güçlendirdi. [Yama notları](/patch-notes) sayfası her değişikliği yama yama listeler.`,
      nextHeading: "Sırada ne var",
      next: ["Eklenti kademe listesi", "Tüm eklentiler", "Şampiyon kademe listesi", "Seçim ekranı: hangi eklentiyi almalı"],
    }),
    pl: translation({
      title: "ARAM: Chaos „Droga do Sławy” (ARAM Mayhem 4.0): gwiazdy wieczoru i 35 nowych ulepszeń",
      description:
        "Droga do Sławy, odsłona ARAM: Chaos z patcha 26.21: czym są gwiazdy wieczoru, wszystkie 35 nowych ulepszeń według rzadkości, 13 usuniętych i co dodał patch 26.22.",
      intro:
        "**Droga do Sławy** to odsłona ARAM: Chaos, która weszła z patchem 26.21; wielu graczy nazywa ją ARAM Mayhem 4.0. Opis patcha od Riot wymienia 8 gwiazd wieczoru, 35 nowych ulepszeń i 13 usuniętych ulepszeń. Każde ulepszenie poniżej prowadzi do własnej strony z efektem, tierem i bohaterami, którzy korzystają z niego najlepiej.",
      whatHeading: "Czym jest Droga do Sławy (4.0)?",
      what: "„4.0” to nazwa nadana przez społeczność; nazwa Riot to Droga do Sławy. Zmieniły się dwie rzeczy: każda gra ma teraz gwiazdę wieczoru, a pula ulepszeń została przebudowana: 35 dodano, 13 usunięto.",
      whenHeading: "Kiedy wyszła?",
      when: "Razem z patchem 26.21. Riot opublikował opis patcha 26.21 20 października 2026 roku.",
      headlinersHeading: "Czym jest gwiazda wieczoru?",
      headliners:
        "W każdej grze występuje jedna gwiazda wieczoru, czyli zespół, którego zasada obowiązuje przez całą grę. Opis patcha od Riot wymienia osiem, wśród nich K/DA, HEARTSTEEL, True Damage i Pentakill. [Każda gwiazda wieczoru i jej zasada](/headliners) jest na jednej stronie, słowami Riot.",
      newHeading: "Wszystkie 35 nowych ulepszeń Drogi do Sławy",
      newLead: "Opis patcha 26.21 wymienia 35 nowych ulepszeń: 10 srebrnych, 19 złotych i 6 pryzmatycznych.",
      silver: "Srebrne (10)",
      gold: "Złote (19)",
      prismatic: "Pryzmatyczne (6)",
      late: `${LATE} są na liście z 26.21, ale dało się je wybrać dopiero od patcha 26.22.`,
      removedHeading: "Które ulepszenia usunięto?",
      removedLead: "Opis patcha 26.21 wymienia 13 ulepszeń jako usunięte:",
      afterHeading: "Co zmieniło się po premierze?",
      after: `Patch 26.22 dodał dwa kolejne ulepszenia, ${AFTER}, osłabił część nowych i wzmocnił część ulepszeń zwiększających przeżywalność. [Opisy patchy](/patch-notes) pokazują każdą zmianę patch po patchu.`,
      nextHeading: "Co dalej",
      next: ["Tier lista ulepszeń", "Wszystkie ulepszenia", "Tier lista bohaterów", "Ekran wyboru: które ulepszenie wziąć"],
    }),
  },
};
