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
    version: "0.3.16",
    date: "2026-12-01",
    items: {
      en: [
        "On the augment screen, each card's badge names its build direction: what most games with that augment built, that share next to the champion's usual share, the core items, and up to two other augments that go the same way. It also marks whether the card keeps the direction of your last augment or switches it. Shares of games only, no win rates; an augment without its own build data gets no direction.",
        "Shared games now also carry each player's double to penta kills, champion damage split into physical, magic and true, and largest critical strike, and say which overlay version sent them.",
        "If wasfun.lol switches augment statistics off, the overlay now keeps that in its saved data, so starting it offline no longer shows the rates again.",
      ],
      "zh-TW": [
        "選增幅裝置時，每張卡的徽章會標出出裝方向：拿這張的對局大多怎麼出、這個比例和這隻英雄平常的比例、核心裝，以及最多兩個走同一路的增幅裝置。也會標出這張卡是延續你上一個增幅的方向，還是換方向。只用對局比例，不用勝率；沒有自己出裝資料的增幅裝置不標方向。",
        "分享的對局另外記錄每位玩家的雙殺到五殺、對英雄傷害的物理／魔法／真實拆分、最大暴擊，並附上送出的覆蓋層版本。",
        "wasfun.lol 關掉增幅統計時，覆蓋層會把這個狀態存進快取，離線重開不會再顯示勝率。",
      ],
      "zh-CN": [
        "选强化符文时，每张卡的徽章会标出出装方向：拿这张的对局大多怎么出、这个比例和这个英雄平时的比例、核心装备，以及最多两个走同一路的强化符文。也会标出这张卡是延续你上一个强化的方向，还是换方向。只用对局比例，不用胜率；没有自己出装数据的强化符文不标方向。",
        "分享的对局另外记录每位玩家的双杀到五杀、对英雄伤害的物理／魔法／真实拆分、最大暴击，并附上发送的覆盖层版本。",
        "wasfun.lol 关闭强化统计时，覆盖层会把这个状态存进缓存，离线重开不会再显示胜率。",
      ],
    },
  },
  {
    version: "0.3.15",
    date: "2026-11-27",
    items: {
      en: [
        "Lighter when idle: the macOS overlay no longer grows in memory each time it looks at the game window, a look the follow loop just made is reused instead of listing the windows again, and the card reader is built only when a Mayhem game is detected.",
        "The build card no longer redraws when nothing changed, and has no 2 Hz clock. The installer is smaller (thin LTO, stripped).",
      ],
      "zh-TW": [
        "閒置時更輕：macOS 覆蓋層不再每次查看遊戲視窗就多佔一點記憶體；跟隨迴圈剛看過的結果會直接重用，不再重複列出視窗；卡片辨識只在偵測到 Mayhem 對局時才建立。",
        "出裝卡在資料沒變時不再重繪，也沒有每秒兩次的時鐘。安裝檔更小（thin LTO、去除符號）。",
      ],
      "zh-CN": [
        "空闲时更轻：macOS 覆盖层不再每次查看游戏窗口就多占一点内存；跟随循环刚看过的结果会直接复用，不再重复列出窗口；卡片识别只在检测到 Mayhem 对局时才创建。",
        "出装卡在数据没变时不再重绘，也没有每秒两次的时钟。安装包更小（thin LTO、去除符号）。",
      ],
    },
  },
  {
    version: "0.3.14",
    date: "2026-11-27",
    items: {
      en: [
        "The overlay now follows the game window and the League client window faster: it looks every 50 ms while the window is in front (it was every second for the game and every half second for champion select), and moves only when the window moved.",
        "New tray item \"Report a problem or idea…\" opens the report form in your browser, in the language League is set to, with the overlay version filled in. The overlay itself sends nothing.",
      ],
      "zh-TW": [
        "覆蓋層現在更快跟上遊戲視窗和 League 用戶端視窗：視窗在最前面時每 50 毫秒看一次（之前遊戲是每秒、選角是每半秒），而且只在視窗移動時才重新擺放。",
        "系統匣新增「回報問題或建議…」，會在瀏覽器開啟回報表單，使用 League 設定的語言並帶入覆蓋層版本。覆蓋層本身不會傳送任何資料。",
      ],
      "zh-CN": [
        "覆盖层现在更快跟上游戏窗口和 League 客户端窗口：窗口在最前面时每 50 毫秒看一次（之前游戏是每秒、选角是每半秒），而且只在窗口移动时才重新摆放。",
        "系统托盘新增「反馈问题或建议…」，会在浏览器打开反馈表单，使用 League 设置的语言并带入覆盖层版本。覆盖层本身不会发送任何数据。",
      ],
    },
  },
  {
    version: "0.3.13",
    date: "2026-11-26",
    items: {
      en: [
        "If you open the overlay after champion select has ended, the shop's item sets are now written once the game is running, so the shop's Recommended tab is filled. A shop that was already open may need to be closed and opened again.",
        "New tray item \"Build card in game\": show the in-game build card only at the shop (default), keep it on screen, or hide it.",
      ],
      "zh-TW": [
        "如果在選角結束後才開啟覆蓋層，商店的出裝組合現在會在遊戲進行中寫入，商店的「建議」分頁就不會是空的。已經開著的商店可能要關掉再開一次。",
        "系統匣新增「遊戲中出裝卡」選項：只在商店顯示（預設）、一直顯示在畫面上，或隱藏。",
      ],
      "zh-CN": [
        "如果在选角结束后才开启覆盖层，商店的出装组合现在会在游戏进行中写入，商店的「建议」分页就不会是空的。已经开着的商店可能要关掉再开一次。",
        "系统托盘新增「游戏中出装卡」选项：只在商店显示（默认）、一直显示在画面上，或隐藏。",
      ],
    },
  },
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
