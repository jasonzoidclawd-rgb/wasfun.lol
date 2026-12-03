import type { Locale } from "@/i18n/routing";
import { PLAYSTYLES_BATCH_2 } from "./batch2";
import { PLAYSTYLES_BATCH_3 } from "./batch3";
import { PLAYSTYLES_BATCH_4 } from "./batch4";

/**
 * Written playstyle notes ("打法流派") for a champion's routes. The routes
 * themselves (which items, how many matches, which augments come with them)
 * are counted by scripts/telemetry/routes/routes.sql and copied into
 * snapshot.json by scripts/playstyles_snapshot.py; this file holds only the
 * words, one entry per language it is written in. A route exists only in the
 * languages it was written in: no machine fallback, no English on a Chinese URL.
 *
 * Every point cites what it rests on (`basis`): a fragment of Riot's item text
 * in that language (public/data/item-text.json), a fragment of the champion's
 * ability text (public/data/abilities.json), or an ability that Riot's data
 * gives a scaling number for. champion-playstyles.test.ts checks each citation
 * against the current data; a point whose basis no longer holds is hidden
 * (playstylePoints), not shown unchecked. Points state what Riot's text says,
 * not what we think is best, and carry no win rate (Riot policy).
 */

export type PointBasis =
  /** a fragment of the item's text (stats or effects) in the point's language */
  | { item: string; fragment: string }
  /** a fragment of the ability's description; `ability` is passive | Q | W | E | R */
  | { ability: string; fragment: string }
  /** Riot's data gives this ability a scaling (AP or total-AD ratio) above zero */
  | { ability: string; scales: "apRatio" | "totalAdRatio" };

export type PlaystylePoint = { text: string; basis: PointBasis[] };
export type PlaystyleRoute = { name: string; points: PlaystylePoint[] };

type PlaystyleTexts = Record<string, Record<number, Partial<Record<Locale, PlaystyleRoute>>>>;

/** the pilot's five champions */
const PLAYSTYLES_PILOT: PlaystyleTexts = {
  missfortune: {
    1: {
      "zh-TW": {
        name: "暴擊物理流",
        points: [
          {
            text: "無盡之刃、蒐集者、多明尼克的問候都附 25% 暴擊率。",
            basis: [
              { item: "3031", fragment: "25% 暴擊率" },
              { item: "6676", fragment: "25% 暴擊率" },
              { item: "3036", fragment: "25% 暴擊率" },
            ],
          },
          {
            text: "好運姐的大絕彈幕每一波都可以暴擊，所以暴擊出裝對大絕也有作用。",
            basis: [{ ability: "R", fragment: "每波彈幕都可以暴擊" }],
          },
          {
            text: "多明尼克的問候對擁有額外生命的敵方英雄多造成 15% 傷害，對方額外生命達到 1500 時為最大。",
            basis: [{ item: "3036", fragment: "對擁有額外生命的敵方英雄造成15%額外傷害。會在對方額外生命達到1500時造成最大傷害" }],
          },
        ],
      },
    },
    2: {
      "zh-TW": {
        name: "法術燃燒流",
        points: [
          {
            text: "黎安卓的折磨與黑焰火炬的效果都由傷害性技能觸發；黎安卓的折磨每秒造成目標 2% 最大生命的魔法傷害，持續 3 秒。",
            basis: [
              { item: "6653", fragment: "傷害性技能時會燃燒敵軍，使其每秒受到2%最大生命的魔法傷害，持續3秒" },
              { item: "2503", fragment: "傷害性技能造成額外魔法傷害，持續3秒" },
            ],
          },
          {
            text: "彈射與槍林彈雨的傷害都含法術強度加成，法術出裝對這兩個技能有作用。",
            basis: [
              { ability: "Q", scales: "apRatio" },
              { ability: "E", scales: "apRatio" },
            ],
          },
          {
            text: "死亡之帽讓總魔法攻擊提升 30%。",
            basis: [{ item: "3089", fragment: "總魔法攻擊提升30%" }],
          },
        ],
      },
    },
    3: {
      "zh-TW": {
        name: "穿透暴擊流",
        points: [
          {
            text: "席利妲咒怨附 35% 物理穿透；傷害性技能會讓生命低於 50% 的敵軍緩速 30%，持續 1 秒。",
            basis: [
              { item: "6694", fragment: "35% 物理穿透" },
              { item: "6694", fragment: "傷害性技能會使生命低於50%的敵軍緩速30%，持續1秒" },
            ],
          },
          {
            text: "蒐集者讓你造成的傷害處決生命低於 5% 的英雄。",
            basis: [{ item: "6676", fragment: "你造成的傷害會處決生命低於5%的英雄" }],
          },
        ],
      },
    },
  },
  ashe: {
    1: {
      "zh-TW": {
        name: "暴擊攻速流",
        points: [
          {
            text: "芮蘭颶風箭讓普攻發射 2 支分裂箭攻擊目標附近的敵軍，每支都附加命中效果。",
            basis: [{ item: "3085", fragment: "普攻會發射2支分裂箭攻擊目標附近的敵軍" }],
          },
          {
            text: "艾希的被動冰霜射擊寫明：她的暴擊無法造成額外傷害，但有更高的緩速效果。這套出裝堆的暴擊率，對她的作用是更高的緩速。",
            basis: [{ ability: "passive", fragment: "艾希的暴擊無法造成額外傷害，但有更高的緩速效果" }],
          },
          {
            text: "雲陶狂箭的暴擊率靠普攻永久累加，最高 25%。",
            basis: [{ item: "3032", fragment: "使用普攻時，永久獲得暴擊率，最高可達25%" }],
          },
        ],
      },
    },
    2: {
      "zh-TW": {
        name: "法術控場流",
        points: [
          {
            text: "魔法水晶箭會暈眩被擊中的英雄，傷害含法術強度加成。",
            basis: [
              { ability: "R", fragment: "暈眩目標" },
              { ability: "R", scales: "apRatio" },
            ],
          },
          {
            text: "惡意增加 20 大絕技能加速，大絕對英雄造成傷害時燃燒地面 3 秒，並降低其魔法防禦。",
            basis: [
              { item: "3118", fragment: "增加20大絕技能加速" },
              { item: "3118", fragment: "大絕對英雄造成傷害時可燃燒地面3秒，每秒造成魔法傷害，並降低其魔法防禦" },
            ],
          },
          {
            text: "帝王命令寫的是：硬控場敵方英雄時，將他們標記為 7% 易傷，持續 4 秒。",
            basis: [{ item: "4005", fragment: "當你硬控場敵方英雄時，將他們標記為7%易傷，持續4秒" }],
          },
        ],
      },
    },
    3: {
      "zh-TW": {
        name: "法術爆發流",
        points: [
          {
            text: "黯影之炎附 110 魔法攻擊與 15 魔法穿透；魔法傷害與真實傷害可對生命低於 40% 的敵軍暴擊，造成 20% 額外傷害。",
            basis: [
              { item: "4645", fragment: "110 魔法攻擊" },
              { item: "4645", fragment: "15 魔法穿透" },
              { item: "4645", fragment: "魔法傷害與真實傷害可對生命低於40%的敵軍暴擊，造成20%額外傷害" },
            ],
          },
          {
            text: "惡意增加 20 大絕技能加速。",
            basis: [{ item: "3118", fragment: "增加20大絕技能加速" }],
          },
        ],
      },
    },
  },
  volibear: {
    1: {
      "zh-TW": {
        name: "攻速混傷流",
        points: [
          {
            text: "史提克彈簧刀同時附 45 物理攻擊與 45 魔法攻擊；充能普攻會觸發連鎖閃電。",
            basis: [
              { item: "3087", fragment: "45 物理攻擊" },
              { item: "3087", fragment: "45 魔法攻擊" },
              { item: "3087", fragment: "你的充能普攻會觸發連鎖閃電" },
            ],
          },
          {
            text: "弗力貝爾的被動讓攻擊與技能提供攻擊速度；W 狂熊撕咬附加命中效果。",
            basis: [
              { ability: "passive", fragment: "弗力貝爾的攻擊與技能會提供攻擊速度" },
              { ability: "W", fragment: "附加命中效果" },
            ],
          },
        ],
      },
    },
    2: {
      "zh-TW": {
        name: "坦克流",
        points: [
          {
            text: "雄心之鋼附 900 生命；附近有敵方英雄數秒後，對其的下一次普攻可造成 70 加上最大生命 6% 的額外物理傷害。",
            basis: [
              { item: "3084", fragment: "900 生命" },
              { item: "3084", fragment: "可造成70加上最大生命6%的額外物理傷害" },
            ],
          },
          {
            text: "W 會治療弗力貝爾、E 會給他護盾；振奮盔甲讓自身受到的治療與護盾效果增加 25%。",
            basis: [
              { ability: "W", fragment: "治療弗力貝爾" },
              { ability: "E", fragment: "獲得一個護盾" },
              { item: "3065", fragment: "自身受到的治療與護盾效果增加25%" },
            ],
          },
        ],
      },
    },
    3: {
      "zh-TW": {
        name: "法術流",
        points: [
          {
            text: "E 蒼穹裂隙與大絕風暴使者的傷害都含法術強度加成。",
            basis: [
              { ability: "E", scales: "apRatio" },
              { ability: "R", scales: "apRatio" },
            ],
          },
          {
            text: "死亡之帽讓總魔法攻擊提升 30%；他的被動最終讓普攻對附近敵人造成額外魔法傷害。",
            basis: [
              { item: "3089", fragment: "總魔法攻擊提升30%" },
              { ability: "passive", fragment: "對附近的敵人造成額外魔法傷害" },
            ],
          },
        ],
      },
    },
  },
  garen: {
    1: {
      "zh-TW": {
        name: "暴擊攻速流",
        points: [
          {
            text: "幻影之舞與無盡之刃各附 25% 暴擊率。",
            basis: [
              { item: "3046", fragment: "25% 暴擊率" },
              { item: "3031", fragment: "25% 暴擊率" },
            ],
          },
          {
            text: "蓋倫的 E 審判迅速旋轉大劍，對附近敵人造成物理傷害，傷害含物理攻擊加成。",
            basis: [
              { ability: "E", fragment: "對附近敵人造成物理傷害" },
              { ability: "E", scales: "totalAdRatio" },
            ],
          },
          {
            text: "步履破壞者的崩壞震波造成物理傷害並緩速鄰近敵軍 35%，每命中一名敵方英雄，增加 35% 隨時間衰減的跑速，持續 3 秒。",
            basis: [{ item: "6631", fragment: "造成物理傷害並緩速鄰近敵軍35%。 每命中一名敵方英雄，便增加35%隨時間衰減的跑速，持續3秒" }],
          },
        ],
      },
    },
    2: {
      "zh-TW": {
        name: "黑色切割者鬥士流",
        points: [
          {
            text: "步履破壞者附 40 物理攻擊、25% 攻擊速度與 450 生命。",
            basis: [
              { item: "6631", fragment: "40 物理攻擊" },
              { item: "6631", fragment: "25% 攻擊速度" },
              { item: "6631", fragment: "450 生命" },
            ],
          },
          {
            text: "蓋倫的 Q 致命打擊讓下一次普攻重傷敵人，造成額外傷害並將其沉默，傷害含物理攻擊加成。",
            basis: [
              { ability: "Q", fragment: "他的下一次普攻會重傷敵人，造成額外傷害並將其沉默" },
              { ability: "Q", scales: "totalAdRatio" },
            ],
          },
        ],
      },
    },
    3: {
      "zh-TW": {
        name: "坦克流",
        points: [
          {
            text: "荊棘之甲附 75 物理防禦；受到普攻時對攻擊者造成魔法傷害，若目標是英雄另外附加 40% 重創，持續 3 秒。",
            basis: [
              { item: "3075", fragment: "75 物理防禦" },
              { item: "3075", fragment: "受到普攻攻擊時，對攻擊者造成魔法傷害；若目標是英雄則另外附加40%重創效果，持續3秒" },
            ],
          },
          {
            text: "蓋倫的 W 勇氣讓他擊殺敵軍時被動增加物防和魔防，啟動時短暫獲得護盾與韌性。",
            basis: [{ ability: "W", fragment: "蓋倫可通過擊殺敵軍來被動增加物防和魔防。他也可以啟動這項技能來短暫獲得護盾與韌性" }],
          },
        ],
      },
    },
  },
  kayle: {
    1: {
      "zh-TW": {
        name: "攻速命中流",
        points: [
          {
            text: "鬼索的狂暴之刃附 25% 攻擊速度，普攻造成 30 額外魔法傷害的命中效果，並可提升 8% 攻速，持續 4 秒，最多累加 4 層。",
            basis: [
              { item: "3124", fragment: "25% 攻擊速度" },
              { item: "3124", fragment: "普攻造成30額外魔法傷害命中效果" },
              { item: "3124", fragment: "普攻可提升8%攻速，持續4秒(最多累加4層)" },
            ],
          },
          {
            text: "凱爾的被動讓她逐漸獲得攻速、跑速和普攻溢散效果。",
            basis: [{ ability: "passive", fragment: "逐漸獲得攻速、跑速和普攻溢散效果" }],
          },
        ],
      },
    },
    2: {
      "zh-TW": {
        name: "攻速混傷流",
        points: [
          {
            text: "納什之牙附 80 魔法攻擊與 50% 攻擊速度；普攻造成額外魔法傷害的命中效果。",
            basis: [
              { item: "3115", fragment: "80 魔法攻擊" },
              { item: "3115", fragment: "50% 攻擊速度" },
              { item: "3115", fragment: "普攻造成額外魔法傷害命中效果" },
            ],
          },
          {
            text: "E 星火熾刃的被動：星體之劍對她攻擊的敵方單位造成額外魔法傷害。",
            basis: [{ ability: "E", fragment: "對她攻擊的敵方單位會造成額外魔法傷害" }],
          },
        ],
      },
    },
    3: {
      "zh-TW": {
        name: "法術流",
        points: [
          {
            text: "黯影之炎附 110 魔法攻擊；魔法傷害與真實傷害可對生命低於 40% 的敵軍暴擊，造成 20% 額外傷害。",
            basis: [
              { item: "4645", fragment: "110 魔法攻擊" },
              { item: "4645", fragment: "魔法傷害與真實傷害可對生命低於40%的敵軍暴擊，造成20%額外傷害" },
            ],
          },
          {
            text: "凱爾的 Q 聖光衝擊波與大絕聖劍審判，傷害都含法術強度加成。",
            basis: [
              { ability: "Q", scales: "apRatio" },
              { ability: "R", scales: "apRatio" },
            ],
          },
        ],
      },
    },
  },
};

/** champion slug → route id (snapshot.json) → text per language */
export const PLAYSTYLES: PlaystyleTexts = { ...PLAYSTYLES_PILOT, ...PLAYSTYLES_BATCH_2, ...PLAYSTYLES_BATCH_3, ...PLAYSTYLES_BATCH_4 };

/** What the section says around the routes, per language it is written in. */
export type PlaystyleLabels = {
  title: (champion: string) => string;
  /** counts: eligible matches, patch; the denominators and what the numbers mean */
  lead: (a: { champion: string; patch: string; eligible: number; routed: number; other: number }) => string;
  share: (rows: string, share: string) => string;
  coreItems: string;
  itemShare: (share: string) => string;
  points: string;
  augments: string;
  augmentsLead: (routeShare: string) => string;
  augmentCount: (onRoute: number, all: number, share: string) => string;
  augmentsNote: string;
  /** "方向 N": the overlay's name for a route */
  direction: (n: number) => string;
  /** a route with no point that Riot's text supports */
  noPoints: string;
  routing: string;
  /** matches with the augment among this route's, against the runner-up route's (null: no other route had 5) */
  routingLine: (a: {
    onRoute: number;
    routeRows: number;
    share: string;
    runnerUp: { route: number; rows: number; routeRows: number; share: string } | null;
  }) => string;
  routingNote: string;
  /** no augment points to this route in our counts */
  noRouting: string;
  /** the section is for signed-in visitors: what the closed card says */
  gateTitle: (champion: string) => string;
  gateDescription: string;
  gateSignIn: string;
};

export const PLAYSTYLE_LABELS: Partial<Record<Locale, PlaystyleLabels>> = {
  "zh-TW": {
    title: (champion) => `${champion}的打法流派`,
    lead: ({ champion, patch, eligible, routed, other }) =>
      `我們蒐集的 ${patch} 版本${champion}對戰結算中，結算時至少有 2 件成裝的有 ${eligible} 筆；每一筆歸入最吻合的一套出裝，共 ${routed} 筆，另有 ${other} 筆不屬於以下任何一套。這是我們自己的統計，只數出現次數與佔比，不含勝率。`,
    share: (rows, share) => `${rows} 筆，佔 ${share}`,
    coreItems: "核心裝備",
    itemShare: (share) => `這套中 ${share} 有帶`,
    points: "這套的重點",
    augments: "常一起出現的增幅",
    augmentsLead: (routeShare) => `拿到這些增幅的對戰，走這套出裝的比例高於整體的 ${routeShare}：`,
    augmentCount: (onRoute, all, share) => `${all} 筆有此增幅，${onRoute} 筆走這套（${share}）`,
    augmentsNote:
      "兩者只是同時出現：可能是拿到增幅才改走這套，也可能是已經走這套才選增幅。出現不足 30 筆的增幅不列。",
    direction: (n) => `方向 ${n}`,
    noPoints: "這個方向目前沒有可引用官方文字的說明。",
    routing: "拿到哪些增幅時偏向這個方向",
    routingLine: ({ onRoute, routeRows, share, runnerUp }) =>
      `這個方向 ${routeRows} 筆中 ${onRoute} 筆有此增幅（${share}）；` +
      (runnerUp
        ? `方向 ${runnerUp.route} 的 ${runnerUp.routeRows} 筆中 ${runnerUp.rows} 筆（${runnerUp.share}）`
        : "其他方向各不到 5 筆有此增幅"),
    routingNote:
      "這是我們蒐集的對戰裡的數量對照，只列在這個方向至少 15 筆、佔比明顯高於其他方向的增幅；同時出現不代表因果。",
    noRouting: "我們蒐集的對戰裡，還沒有增幅明顯偏向這個方向（需在這個方向至少 15 筆）。",
    gateTitle: (champion) => `${champion}的打法流派`,
    gateDescription: "這個英雄有哪幾套出裝、各佔多少筆，以及每套的重點與常一起出現的增幅。註冊並登入後即可查看。",
    gateSignIn: "登入查看打法流派",
  },
};

export function playstyleRoute(slug: string, routeId: number, locale: string): PlaystyleRoute | null {
  return (PLAYSTYLES[slug]?.[routeId] as Partial<Record<string, PlaystyleRoute>> | undefined)?.[locale] ?? null;
}
