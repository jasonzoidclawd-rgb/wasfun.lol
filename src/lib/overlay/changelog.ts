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
    version: "0.3.19",
    date: "2026-12-08",
    items: {
      en: [
        "When a card's augment doesn't steer the build, its badge now shows \"Most built\": the core items that more than half of the games with that augment built, with that share next to the champion's usual share. The line stays when the badges fold in a small window. Shares of games only, no win rates; when no build holds more than half of those games, nothing is shown.",
      ],
      "zh-TW": [
        "增幅卡沒有偏向某套出裝時，徽章改顯示「多數出裝」：拿這張的對局過半出的核心裝，以及這個比例和這隻英雄平常的比例。視窗較小、徽章收行時這一行會保留。只用對局比例，不用勝率；沒有一套出裝過半時不顯示。",
      ],
      "zh-CN": [
        "强化卡没有偏向某套出装时，徽章改显示「多数出装」：拿这张的对局过半出的核心装备，以及这个比例和这个英雄平常的比例。窗口较小、徽章收行时这一行会保留。只用对局比例，不用胜率；没有一套出装过半时不显示。",
      ],
    },
  },
  {
    version: "0.3.18",
    date: "2026-12-07",
    items: {
      en: [
        "Augment badges now form one row above the cards: each badge is as wide as its card, all stand on the same line at the same height, and they no longer overlap.",
        "Badge plates are now opaque, so the game's kill announcements no longer show through the numbers.",
        "In a small window, the lines least needed to choose (other augments of the direction, core items, then the shares line) fold away so the badges stay inside the window; the \"Reroll beats best\" line now runs under the rates across the whole badge.",
        "The \"Live rates unavailable\" note now sits above the row of badges instead of over the middle one.",
      ],
      "zh-TW": [
        "增幅徽章改為卡片上方的一整排：每塊和卡片一樣寬、站在同一條線上、一樣高，不再互相重疊。",
        "徽章底板改為不透明，遊戲的擊殺公告不會再透到數字上。",
        "視窗較小時，會依序收起選卡時最不需要的行（同路增幅、核心裝、佔比行），讓徽章留在視窗內；「重骰勝過最佳」改放在數據下方，橫跨整塊徽章。",
        "「即時勝率暫時無法取得」的提示改放在整排徽章上方，不再蓋住中間那塊。",
      ],
      "zh-CN": [
        "强化徽章改为卡片上方的一整排：每块和卡片一样宽、站在同一条线上、一样高，不再互相重叠。",
        "徽章底板改为不透明，游戏的击杀公告不会再透到数字上。",
        "窗口较小时，会依次收起选卡时最不需要的行（同路强化、核心装备、占比行），让徽章留在窗口内；「重掷胜过最佳」改放在数据下方，横跨整块徽章。",
        "「实时胜率暂时无法获取」的提示改放在整排徽章上方，不再盖住中间那块。",
      ],
    },
  },
  {
    version: "0.3.17",
    date: "2026-12-02",
    items: {
      en: [
        "Augment badge numbers now sit inside a single right-aligned plate with a hairline separating rates from the pair, direction and item lines.",
        "For champions with two or more counted play routes on the current patch, augment card directions and the shop's taken-augment item set now follow those play routes (shares only, no win rates).",
        "Change arrows now appear only beside all-picks rates (not round-specific picks), and the \"Reroll beats best\" line is hidden when an S+ card is already offered.",
        "Each change in what an open augment screen was read as is now written to a local offer-reads.jsonl file in the app data folder (kept on your computer only, never uploaded).",
      ],
      "zh-TW": [
        "增幅徽章的數字改為集中在單一右對齊底板內，並以細線把數據與搭配、方向和裝備行分開。",
        "在目前版本有兩條以上統計打法路線的英雄，增幅卡方向與選取後的商店出裝組合現在會依打法路線顯示（只用佔比，不含勝率）。",
        "變動箭頭現在只出現在整體數據旁（不再出現在單輪選取數據旁）；場上已有 S+ 卡片時不再顯示「重骰勝過最佳」行。",
        "每次開啟選增幅畫面時的辨識結果變動，會寫入本機應用程式資料夾的 offer-reads.jsonl（只留在本機，不會上傳）。",
      ],
      "zh-CN": [
        "强化徽章的数字改为集中在单一右对齐底板内，并用细线把数据与搭配、方向和装备行分开。",
        "在当前版本有两条以上统计打法路线的英雄，强化卡方向与选取后的商店出装组合现在会按打法路线显示（只用占比，不含胜率）。",
        "变动箭头现在只出现在整体数据旁（不再出现在单轮选取数据旁）；场上已有 S+ 卡片时不再显示「重随胜过最佳」行。",
        "每次打开选强化画面时的识别结果变动，会写入本机应用数据目录的 offer-reads.jsonl（仅留在本机，不会上传）。",
      ],
    },
  },
  {
    version: "0.3.16",
    date: "2026-12-01",
    items: {
      en: [
        "Press Home during a Mayhem champion select or game (Fn + Left Arrow on Mac keyboards without a Home key) to hide or show the overlay; the tray or menu-bar Hide overlay item works at any time.",
        "On the augment screen, each card's badge names its build direction: what most games with that augment built, that share next to the champion's usual share, the core items, and up to two other augments that go the same way. It also marks whether the card keeps the direction of your last augment or switches it. Shares of games only, no win rates; an augment without its own build data gets no direction.",
        "Shared games now also carry each player's double to penta kills, champion damage split into physical, magic and true, and largest critical strike, and say which overlay version sent them.",
        "If wasfun.lol switches augment statistics off, the overlay now keeps that in its saved data, so starting it offline no longer shows the rates again.",
      ],
      "zh-TW": [
        "在大混戰選角或對局中按 Home 鍵（沒有 Home 鍵的 Mac 鍵盤按 Fn + 左方向鍵）即可隱藏或重新顯示覆蓋層；系統匣或選單列的 Hide overlay 隨時都能用。",
        "選增幅裝置時，每張卡的徽章會標出出裝方向：拿這張的對局大多怎麼出、這個比例和這隻英雄平常的比例、核心裝，以及最多兩個走同一路的增幅裝置。也會標出這張卡是延續你上一個增幅的方向，還是換方向。只用對局比例，不用勝率；沒有自己出裝資料的增幅裝置不標方向。",
        "分享的對局另外記錄每位玩家的雙殺到五殺、對英雄傷害的物理／魔法／真實拆分、最大暴擊，並附上送出的覆蓋層版本。",
        "wasfun.lol 關掉增幅統計時，覆蓋層會把這個狀態存進快取，離線重開不會再顯示勝率。",
      ],
      "zh-CN": [
        "在大乱斗选角或对局中按 Home 键（没有 Home 键的 Mac 键盘按 Fn + 左方向键）即可隐藏或重新显示覆盖层；系统托盘或菜单栏的 Hide overlay 随时可用。",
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
