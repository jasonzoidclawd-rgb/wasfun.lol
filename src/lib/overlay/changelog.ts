/**
 * What each overlay release changed, for the /overlay page. One entry per
 * released version, newest first, written when the release is cut (the
 * release workflow's own notes are one line: version and data patch). Each
 * line says only what the code of that release does; nothing is claimed as
 * tested in a game unless it was. Languages without a text show English.
 */
export interface ChangelogEntry {
  version: string;
  /** Release date, UTC, YYYY-MM-DD. */
  date: string;
  items: { en: string[]; "zh-TW": string[]; "zh-CN": string[] };
}

export const OVERLAY_CHANGELOG: readonly ChangelogEntry[] = [
  {
    version: "0.3.12",
    date: "2026-11-22",
    items: {
      en: [
        "Reads and grades the four-card augment screen, not only the three-card one.",
        "Finds your champion from every name the game gives for it, and from your champion select pick when none of them matches, so the grades come back when the game's name was not recognised. The diagnostics panel now says what the game sent when nothing matched.",
        "The shop's item sets no longer carry padding icons that showed up twice.",
      ],
      "zh-TW": [
        "除了三張卡，也能讀取並評級四張卡的增幅裝置畫面。",
        "用遊戲給的每一個名稱去找你的英雄；都對不上時，改用你在選角時鎖定的英雄，所以遊戲給的名稱認不出來時，評級也會回來。診斷面板現在會顯示遊戲傳來的內容。",
        "商店的出裝組合不再帶有重複出現的墊檔圖示。",
      ],
      "zh-CN": [
        "除了三张卡，也能读取并评级四张卡的增幅装置画面。",
        "用游戏给出的每一个名称去找你的英雄；都对不上时，改用你在选角时锁定的英雄，所以游戏给的名称识别不了时，评级也会回来。诊断面板现在会显示游戏传来的内容。",
        "商店的出装组合不再带有重复出现的垫档图标。",
      ],
    },
  },
];

/** Entries for the page, newest first, each with the text for `locale` (English where it has none). */
export function changelogFor(locale: string): Array<{ version: string; date: string; items: string[] }> {
  const key = locale === "zh-TW" || locale === "zh-CN" ? locale : "en";
  return OVERLAY_CHANGELOG.map((entry) => ({
    version: entry.version,
    date: entry.date,
    items: entry.items[key].length > 0 ? entry.items[key] : entry.items.en,
  }));
}
