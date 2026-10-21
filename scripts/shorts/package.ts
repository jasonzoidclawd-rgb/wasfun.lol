/**
 * Posting package for a clip: per-platform title, description and tags, the tracked
 * link, and the checks a person does before uploading. Our own copy only; the same
 * banned-word rules as the clip apply (qa.ts lintTexts). Nothing here posts anything.
 *
 * Platform limits used: YouTube title 100 chars; Bilibili title 80 (unverified, kept
 * conservative); TikTok caption 2200.
 */

import type { ExplainerFacts } from "./facts";
import { endSceneFor, localePrefix, type Locale } from "./storyboards";

export interface PackageOptions {
  baseUrl: string;
}

export type ClipKind = "augment-explainer" | "reword" | "patch-day" | "headliners";

export interface PackageInput {
  id: string;
  kind: ClipKind;
  locale: Locale;
  /** Name of the augment or item, or the patch version for patch-day clips. */
  subject: string;
  /** Site page the link points at, without the locale prefix: "/augments/twin-fire". */
  pagePath: string;
  /** The quoted text is shown in English on a localized clip. */
  fallbackText?: boolean;
}

export interface ClipPackage {
  id: string;
  locale: Locale;
  link: string;
  platforms: {
    youtube: { title: string; description: string; tags: string[] };
    tiktok: { caption: string };
    bilibili: { title: string; description: string; tags: string[] };
  };
  checklist: string[];
}

interface KindCopy {
  youtubeTitle: (subject: string) => string;
  tiktok: (subject: string) => string;
  bilibiliTitle: (subject: string) => string;
  intro: (subject: string) => string;
  more: string;
}

interface Copy {
  kinds: Record<ClipKind, KindCopy>;
  credit: string;
  tags: string[];
}

// Machine-written outside English; every non-English line needs a native read before posting.
const COPY: Record<Locale, Copy> = {
  en: {
    kinds: {
      "augment-explainer": {
        youtubeTitle: (n) => `${n}: what this ARAM Mayhem augment does`,
        tiktok: (n) => `${n} in ARAM Mayhem: what it does`,
        bilibiliTitle: (n) => `${n}: ARAM Mayhem augment explained`,
        intro: (n) => `What ${n} does in ARAM Mayhem, in the game's own words.`,
        more: "Full details",
      },
      reword: {
        youtubeTitle: (n) => `${n} reworded on PBE (not final)`,
        tiktok: (n) => `${n} reworded on PBE (not final)`,
        bilibiliTitle: (n) => `${n} reworded on PBE (not final)`,
        intro: (n) => `${n} changed wording on the PBE. Before and after, read from the game files. Not final.`,
        more: "Every PBE change",
      },
      "patch-day": {
        youtubeTitle: (v) => `Patch ${v} changes at a glance`,
        tiktok: (v) => `Patch ${v} changes at a glance`,
        bilibiliTitle: (v) => `Patch ${v} changes at a glance`,
        intro: (v) => `What changed in patch ${v}, read from the game files.`,
        more: "Every change",
      },
      headliners: {
        youtubeTitle: () => "Every ARAM Mayhem Headliner and its rule",
        tiktok: () => "Every ARAM Mayhem Headliner and its rule",
        bilibiliTitle: () => "Every ARAM Mayhem Headliner and its rule",
        intro: () => "Every Headliner band in ARAM Mayhem and the rule it adds to a game, in Riot's own words.",
        more: "All Headliners",
      },
    },
    credit: "Game text and art: Riot Games. Descriptions via the League of Legends Wiki and CommunityDragon.",
    tags: ["ARAMMayhem", "LeagueOfLegends", "LoL", "Mayhem"],
  },
  "zh-TW": {
    kinds: {
      "augment-explainer": {
        youtubeTitle: (n) => `${n}｜ARAM 大混戰增幅效果說明`,
        tiktok: (n) => `${n}｜ARAM 大混戰增幅效果`,
        bilibiliTitle: (n) => `${n}｜ARAM 大混戰增幅效果說明`,
        intro: (n) => `ARAM 大混戰增幅「${n}」的效果，直接取自遊戲內文字。`,
        more: "完整資料",
      },
      reword: {
        youtubeTitle: (n) => `${n}｜PBE 文字調整（非最終版本）`,
        tiktok: (n) => `${n}｜PBE 文字調整（非最終版本）`,
        bilibiliTitle: (n) => `${n}｜PBE 文字調整（非最終版本）`,
        intro: (n) => `「${n}」在 PBE 上改了文字，調整前後對照取自遊戲檔案，非最終版本。`,
        more: "所有 PBE 變動",
      },
      "patch-day": {
        youtubeTitle: (v) => `${v} 版本變動一覽`,
        tiktok: (v) => `${v} 版本變動一覽`,
        bilibiliTitle: (v) => `${v} 版本變動一覽`,
        intro: (v) => `${v} 版本有哪些變動，資料取自遊戲檔案。`,
        more: "所有變動",
      },
      headliners: {
        youtubeTitle: () => "ARAM 大混戰全部主秀英雄與規則",
        tiktok: () => "ARAM 大混戰全部主秀英雄與規則",
        bilibiliTitle: () => "ARAM 大混戰全部主秀英雄與規則",
        intro: () => "ARAM 大混戰每位主秀英雄為對局加入的規則，以 Riot 原文呈現。",
        more: "所有主秀英雄",
      },
    },
    credit: "遊戲文字與美術：Riot Games。說明文字來自 League of Legends Wiki 與 CommunityDragon。",
    tags: ["英雄聯盟", "大混戰", "ARAM", "LoL"],
  },
  "zh-CN": {
    kinds: {
      "augment-explainer": {
        youtubeTitle: (n) => `${n}｜ARAM 乱斗强化符文效果说明`,
        tiktok: (n) => `${n}｜ARAM 乱斗强化符文效果`,
        bilibiliTitle: (n) => `${n}｜ARAM 乱斗强化符文效果说明`,
        intro: (n) => `ARAM 乱斗强化符文「${n}」的效果，取自游戏内文字。`,
        more: "完整资料",
      },
      reword: {
        youtubeTitle: (n) => `${n}｜PBE 文字调整（非最终版本）`,
        tiktok: (n) => `${n}｜PBE 文字调整（非最终版本）`,
        bilibiliTitle: (n) => `${n}｜PBE 文字调整（非最终版本）`,
        intro: (n) => `「${n}」在 PBE 上改了文字，调整前后对照取自游戏文件，非最终版本。`,
        more: "所有 PBE 变动",
      },
      "patch-day": {
        youtubeTitle: (v) => `${v} 版本变动一览`,
        tiktok: (v) => `${v} 版本变动一览`,
        bilibiliTitle: (v) => `${v} 版本变动一览`,
        intro: (v) => `${v} 版本有哪些变动，数据取自游戏文件。`,
        more: "所有变动",
      },
      headliners: {
        youtubeTitle: () => "ARAM 乱斗全部赛季之星与规则",
        tiktok: () => "ARAM 乱斗全部赛季之星与规则",
        bilibiliTitle: () => "ARAM 乱斗全部赛季之星与规则",
        intro: () => "ARAM 乱斗每位赛季之星为对局加入的规则，以 Riot 原文呈现。",
        more: "所有赛季之星",
      },
    },
    credit: "游戏文字与美术：Riot Games。说明文字来自 League of Legends Wiki 与 CommunityDragon。",
    tags: ["英雄联盟", "海克斯大乱斗", "ARAM", "LoL"],
  },
  ja: {
    kinds: {
      "augment-explainer": {
        youtubeTitle: (n) => `${n}｜ARAMメイヘム オーグメントの効果`,
        tiktok: (n) => `${n}｜ARAMメイヘム オーグメント効果`,
        bilibiliTitle: (n) => `${n}｜ARAMメイヘム オーグメントの効果`,
        intro: (n) => `ARAMメイヘムのオーグメント「${n}」の効果を、ゲーム内テキストで紹介します。`,
        more: "詳細",
      },
      reword: {
        youtubeTitle: (n) => `${n}｜PBEで文言変更（確定ではありません）`,
        tiktok: (n) => `${n}｜PBEで文言変更（確定ではありません）`,
        bilibiliTitle: (n) => `${n}｜PBEで文言変更（確定ではありません）`,
        intro: (n) => `「${n}」の文言がPBEで変わりました。変更前後をゲームファイルから読み取っています。確定ではありません。`,
        more: "PBEの変更一覧",
      },
      "patch-day": {
        youtubeTitle: (v) => `パッチ${v} 変更点まとめ`,
        tiktok: (v) => `パッチ${v} 変更点まとめ`,
        bilibiliTitle: (v) => `パッチ${v} 変更点まとめ`,
        intro: (v) => `パッチ${v}の変更点を、ゲームファイルから読み取って紹介します。`,
        more: "すべての変更",
      },
      headliners: {
        youtubeTitle: () => "ARAMメイヘム 全ヘッドライナーとルール",
        tiktok: () => "ARAMメイヘム 全ヘッドライナーとルール",
        bilibiliTitle: () => "ARAMメイヘム 全ヘッドライナーとルール",
        intro: () => "ARAMメイヘムの各ヘッドライナーが試合に加えるルールを、Riotの原文で紹介します。",
        more: "すべてのヘッドライナー",
      },
    },
    credit: "ゲームテキストとアート: Riot Games。説明文は League of Legends Wiki と CommunityDragon 経由。",
    tags: ["リーグ・オブ・レジェンド", "LoL", "ARAM", "メイヘム"],
  },
  ko: {
    kinds: {
      "augment-explainer": {
        youtubeTitle: (n) => `${n}｜ARAM 아수라장 증강 효과`,
        tiktok: (n) => `${n}｜ARAM 아수라장 증강 효과`,
        bilibiliTitle: (n) => `${n}｜ARAM 아수라장 증강 효과`,
        intro: (n) => `ARAM 아수라장 증강 「${n}」의 효과를 게임 내 텍스트로 소개합니다.`,
        more: "자세히 보기",
      },
      reword: {
        youtubeTitle: (n) => `${n}｜PBE 문구 변경 (확정 아님)`,
        tiktok: (n) => `${n}｜PBE 문구 변경 (확정 아님)`,
        bilibiliTitle: (n) => `${n}｜PBE 문구 변경 (확정 아님)`,
        intro: (n) => `「${n}」의 문구가 PBE에서 바뀌었습니다. 변경 전후를 게임 파일에서 읽었습니다. 확정이 아닙니다.`,
        more: "PBE 변경점 전체",
      },
      "patch-day": {
        youtubeTitle: (v) => `패치 ${v} 변경점 한눈에`,
        tiktok: (v) => `패치 ${v} 변경점 한눈에`,
        bilibiliTitle: (v) => `패치 ${v} 변경점 한눈에`,
        intro: (v) => `패치 ${v}에서 바뀐 점을 게임 파일에서 읽어 소개합니다.`,
        more: "모든 변경점",
      },
      headliners: {
        youtubeTitle: () => "ARAM 아수라장 모든 헤드라이너와 규칙",
        tiktok: () => "ARAM 아수라장 모든 헤드라이너와 규칙",
        bilibiliTitle: () => "ARAM 아수라장 모든 헤드라이너와 규칙",
        intro: () => "ARAM 아수라장 헤드라이너가 게임에 더하는 규칙을 Riot 원문 그대로 소개합니다.",
        more: "모든 헤드라이너",
      },
    },
    credit: "게임 텍스트와 아트: Riot Games. 설명은 League of Legends Wiki 및 CommunityDragon 기준.",
    tags: ["리그오브레전드", "롤", "아수라장", "ARAM"],
  },
};

const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1)}…`);

function trackedLink(link: string, platform: string, campaign: string): string {
  return `${link}?utm_source=${platform}&utm_medium=short&utm_campaign=${campaign}`;
}

function checklist(input: PackageInput): string[] {
  const items = [
    "Watch the clip once with the sound off: can it be read start to finish?",
    input.kind === "augment-explainer"
      ? "Compare the quoted text with the in-game augment card when you can (the data refreshes every 12 hours)."
      : input.kind === "headliners"
        ? "Compare each band's name and rule with the game client or Riot's 26.21 notes. If the clip's first card says PBE, wait for the live client's text before posting."
        : "Compare every number and wording with the game or Riot's notes (the data is a CommunityDragon diff and the PBE can change again).",
    "Pick cover.png as the cover: the clip loops into an empty stage, so its first frame is blank.",
    "Add a licensed sound inside the app; no music is baked into the file.",
    "Paste the description as it is: it carries the data credit and the Riot disclaimer.",
    "Add no statistics, tiers or advice in the title, caption or comments.",
  ];
  if (input.locale === "zh-TW") items.push("The owner reads the zh-TW copy before it is posted (machine-written).");
  else if (input.locale !== "en") items.push(`A native ${input.locale} reader checks the copy first: it is machine-written.`);
  if (input.fallbackText) items.push("The description is shown in English on this clip: say so in the caption or skip this locale.");
  return items;
}

export function buildPackage(input: PackageInput, options: PackageOptions): ClipPackage {
  const c = COPY[input.locale];
  const k = c.kinds[input.kind];
  const link = `${options.baseUrl.replace(/\/$/, "")}${localePrefix(input.locale)}${input.pagePath}`;
  const end = endSceneFor(input.locale);
  const disclaimer = end.type === "end" ? end.disclaimer : "";
  const hashtags = c.tags.map((t) => `#${t}`).join(" ");

  const description = (platform: string) =>
    [k.intro(input.subject), "", `${k.more}: ${trackedLink(link, platform, input.kind)}`, "", c.credit, disclaimer, "", hashtags].join("\n");

  return {
    id: input.id,
    locale: input.locale,
    link,
    platforms: {
      youtube: { title: clip(k.youtubeTitle(input.subject), 100), description: description("youtube"), tags: c.tags },
      tiktok: { caption: clip(`${k.tiktok(input.subject)} ${hashtags}`, 2200) },
      bilibili: { title: clip(k.bilibiliTitle(input.subject), 80), description: description("bilibili"), tags: c.tags },
    },
    checklist: checklist(input),
  };
}

export function buildExplainerPackage(facts: ExplainerFacts, locale: Locale, options: PackageOptions): ClipPackage {
  return buildPackage(
    {
      id: `augment:${facts.slug}`,
      kind: "augment-explainer",
      locale,
      subject: facts.displayName,
      pagePath: `/augments/${facts.slug}`,
    },
    options,
  );
}
