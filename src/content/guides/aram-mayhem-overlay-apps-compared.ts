import type { Guide, GuideTranslation } from "@/lib/guides/catalog";

/**
 * In-game augment helpers compared, in every language (owner request
 * 2026-11-13: appear where competitors are searched). On 2026-11-13 the first
 * Google page for "best aram mayhem overlay", "blitz aram mayhem overlay",
 * "your.gg aram mayhem overlay" and "aramkit alternative" was third-party
 * lists and reddit threads; one competitor's own comparison article held five
 * of those searches (and ranked in Polish and French), with no Mac app in it.
 * Korean players are suggested "칼바람 아수라장 증강 티어 프로그램".
 *
 * The page says up front that wasfun.app is ours. Every line about another
 * tool is what its own page said on 2026-11-13, read from the Mac mini
 * (/mnt/project-files/market-map-2026-11-13/mini-measurements.md and
 * competitors-report.md Appendix B): OP.GG Desktop patch notes (2.0.11_B
 * 2026-02-04, 2.1.1 2026-03-31), blitz.gg/lol/overlays, Hexgate's own
 * comparison article and home page, the valkia/aramgg_client README and
 * releases, aramkit.com/en-US/client, aramhex.com, alunhex.com. YOUR.GG's own
 * site was not read: the one line about it is how its overlay is advertised.
 * Prices, user counts, daily limits as numbers and platforms nobody states
 * are left out, not guessed. The lines about wasfun.app repeat the /overlay
 * page. No win rates, and no ranking of the other tools: we cannot measure
 * their accuracy. Helpers that automate the client are not listed.
 */

/** The page each tool's row was read on, in table order (pinned by guides.test.ts). */
const SOURCES = {
  wasfun: "/overlay",
  opgg: "https://op.gg/desktop/en/patch-notes",
  blitz: "https://blitz.gg/lol/overlays",
  hexgate: "https://hexgate.app/blog/aram-mayhem-overlay/",
  aramgg: "https://github.com/valkia/aramgg_client",
  aramkit: "https://aramkit.com/en-US/client",
  aramhex: "https://aramhex.com",
  alunhex: "https://alunhex.com",
} as const;

type Tool = keyof typeof SOURCES;
type Row = [shows: string, runsOn: string];

type Copy = {
  title: string;
  description: string;
  intro: string;
  tableHeading: string;
  columns: [app: string, shows: string, runsOn: string];
  /** How this language writes the three names that are not bare product names. */
  labels: { aramgg: string; aramkit: string; alunhex: string };
  rows: Record<Tool, Row>;
  yourgg: string;
  freeHeading: string;
  free: string;
  macHeading: string;
  mac: string;
  diffHeading: string;
  diff: [grades: string, limits: string];
  webHeading: string;
  web: string;
};

function translation(c: Copy): GuideTranslation {
  const names: Record<Tool, string> = {
    wasfun: "wasfun.app",
    opgg: "OP.GG Desktop",
    blitz: "Blitz",
    hexgate: "Hexgate",
    aramgg: c.labels.aramgg,
    aramkit: c.labels.aramkit,
    aramhex: "AramHex",
    alunhex: c.labels.alunhex,
  };
  const rows = (Object.keys(SOURCES) as Tool[])
    .map((tool) => `| [${names[tool]}](${SOURCES[tool]}) | ${c.rows[tool][0]} | ${c.rows[tool][1]} |`)
    .join("\n");
  return {
    title: c.title,
    description: c.description,
    body: `
${c.intro}

## ${c.tableHeading}

| ${c.columns.join(" | ")} |
|---|---|---|
${rows}

${c.yourgg}

## ${c.freeHeading}

${c.free}

## ${c.macHeading}

${c.mac}

## ${c.diffHeading}

${c.diff[0]}

${c.diff[1]}

## ${c.webHeading}

${c.web}
`,
  };
}

export const aramMayhemOverlayAppsCompared: Guide = {
  slug: "aram-mayhem-overlay-apps-compared",
  published: "2026-11-13",
  patch: "26.22",
  translations: {
    en: translation({
      title: "ARAM Mayhem overlay apps compared: 9 augment helpers for Windows and Mac",
      description:
        "ARAM Mayhem overlays side by side: wasfun.app, OP.GG Desktop, Blitz, Hexgate, YOUR.GG, the aramgg client, ARAMKit, AramHex, alunhex. What each shows, where it runs, which are free.",
      intro:
        "An overlay puts a rating on the augment cards while you choose, so you don't have to tab out to a tier list. Nine tools do this for ARAM: Mayhem. We make wasfun.app, the first row; every line about another tool is what its own page said on November 13, 2026. All are third-party tools; none is made by Riot Games.",
      tableHeading: "The overlays at a glance",
      columns: ["App", "What it shows when you pick an augment", "Runs on"],
      labels: { aramgg: "aramgg client", aramkit: "ARAMKit client", alunhex: "alunhex" },
      rows: {
        wasfun: [
          "A grade from S+ to C on each card for the champion you are playing, with that pick's win rate and pick rate, and the chance a reroll beats your best card",
          "Windows 10 and 11, Mac (Apple silicon)",
        ],
        opgg: [
          "An Augment Tier Overlay with tier ranks and tips for each choice (added February 4, 2026, reworked March 31, 2026)",
          "Desktop app, in windowed or borderless mode",
        ],
        blitz: ["Its ARAM Mayhem Augments Overlay: a hand-crafted augment tier list shown in game as you pick", "Desktop app"],
        hexgate: [
          "A tier badge from S to D under each card, updated when you reroll; it says it reads the cards from the screen with Windows text recognition",
          "Windows 10 or later",
        ],
        aramgg: [
          "Reads the three augment cards in game and gives champion advice in champion select; its README says it is read-only, with no auto-pick, lock or trade",
          "Windows installer, Mac zip",
        ],
        aramkit: ["An in-game companion that runs as a local desktop client", "Desktop app"],
        aramhex: [
          "A desktop helper in Simplified Chinese, built on China-server games; it says it uses screen capture only, with no client hook",
          "Windows",
        ],
        alunhex: ["A desktop assistant in Simplified Chinese", "Windows 10 and 11"],
      },
      yourgg: "YOUR.GG also advertises an ARAM MAYHEM Augment Overlay as part of its paid membership.",
      freeHeading: "Which ARAM Mayhem overlays are free?",
      free: "[wasfun.app](/overlay) is free and needs no account. The aramgg client is a free download on GitHub. AramHex and alunhex are free downloads from their own sites. Hexgate has a free tier with a daily limit and paid plans above it. YOUR.GG's overlay comes with a paid membership.",
      macHeading: "Which ARAM Mayhem overlays work on a Mac?",
      mac: "wasfun.app has a Mac version for Apple silicon (M1 or later). The aramgg client publishes a Mac zip next to its Windows installer. Hexgate, AramHex and alunhex are Windows programs.",
      diffHeading: "What does wasfun.app show that a tier list does not?",
      diff: [
        "A general tier list gives an augment one rank for everyone. wasfun.app grades each card you are offered for the champion you are playing, at the pick you are on, and shows how the numbers moved since the last statistics release. On your best card it adds the chance that a reroll brings something better, and after a reroll it shows whether the new card beats the one it replaced.",
        "It never clicks, picks or plays for you. It reads only your screen and your own champion select, and it does not inject into the game.",
      ],
      webHeading: "Don't want to install anything?",
      web: "The same grades are on the web. On the [Pick screen](/pick) you tap the three augments you were offered and get each card's grade for your champion. The [augment tier list](/tier-list) ranks every augment, and each [champion page](/champions) lists that champion's best augments.",
    }),
    "zh-TW": translation({
      title: "海克斯大亂鬥增幅裝置輔助工具比較：9 款選卡時顯示評級的程式（Windows、Mac）",
      description:
        "隨機單中：大混戰（海克斯大亂鬥、海鬥）遊戲內增幅裝置輔助工具比較：wasfun.app、OP.GG Desktop、Blitz、Hexgate、YOUR.GG、aramgg 用戶端、ARAMKit、AramHex、alunhex。各自顯示什麼、支援哪些系統、哪些免費。",
      intro:
        "這類輔助工具會在你選增幅裝置時，直接在卡片上顯示評級，不用切出去查強度榜。隨機單中：大混戰（海克斯大亂鬥）目前有九款這樣的工具。先說清楚：wasfun.app 是本站自己做的，排在表格第一列；其他工具寫的都是各家在 2026 年 11 月 13 日自己頁面上的說法。這些全部是第三方工具，沒有一款是 Riot Games 做的。",
      tableHeading: "一張表看完",
      columns: ["工具", "選增幅裝置時顯示什麼", "支援系統"],
      labels: { aramgg: "aramgg 用戶端", aramkit: "ARAMKit 用戶端", alunhex: "alunhex（阿伦海斗）" },
      rows: {
        wasfun: [
          "依你正在玩的英雄，在每張卡上顯示 S+ 到 C 的評級，附上這一輪的勝率與選取率，以及重骰勝過你最好那張卡的機率",
          "Windows 10、11，Mac（Apple 晶片）",
        ],
        opgg: ["增幅裝置評級 Overlay：每個選項的評級與提示（2026 年 2 月 4 日加入，3 月 31 日改版）", "桌面程式，需視窗或無邊框模式"],
        blitz: ["ARAM Mayhem Augments Overlay：選卡時在遊戲內顯示它人工整理的增幅裝置強度榜", "桌面程式"],
        hexgate: ["每張卡下方顯示 S 到 D 的評級徽章，重骰後會更新；它說是用 Windows 文字辨識從畫面讀取卡片", "Windows 10 以上"],
        aramgg: [
          "讀取遊戲內的三張增幅裝置卡，選角階段給英雄建議；它的說明文件寫明只讀取，不會自動選、鎖定或交換",
          "Windows 安裝檔、Mac 壓縮檔",
        ],
        aramkit: ["在本機執行的遊戲內輔助程式", "桌面程式"],
        aramhex: ["簡體中文的桌面輔助程式，資料來自中國伺服器；它說只用螢幕擷取，不掛接用戶端", "Windows"],
        alunhex: ["簡體中文的桌面輔助程式", "Windows 10、11"],
      },
      yourgg: "另外，YOUR.GG 把 ARAM MAYHEM Augment Overlay 放在它的付費會員方案裡宣傳。",
      freeHeading: "哪些是免費的？",
      free: "[wasfun.app](/overlay) 免費，而且不用帳號。aramgg 用戶端可以在 GitHub 免費下載。AramHex 和 alunhex 在各自的網站免費下載。Hexgate 有每日限額的免費方案，超過要付費。YOUR.GG 的 Overlay 要付費會員。",
      macHeading: "哪些能在 Mac 上用？",
      mac: "wasfun.app 有 Apple 晶片（M1 或更新）的 Mac 版。aramgg 用戶端除了 Windows 安裝檔，也有 Mac 壓縮檔。Hexgate、AramHex 和 alunhex 是 Windows 程式。",
      diffHeading: "wasfun.app 比強度榜多了什麼？",
      diff: [
        "一般的強度榜給每個增幅裝置一個對所有人都一樣的排名。wasfun.app 是依你正在玩的英雄、你現在這一輪，替你拿到的每張卡評級，並顯示數字和上一次統計更新相比變動多少。你最好的那張卡會多一個「重骰換到更好卡片的機率」，重骰之後也會顯示新卡有沒有勝過被換掉的那張。",
        "它不會替你點擊、選卡或操作。它只看你的畫面和你自己的選角，不注入遊戲。",
      ],
      webHeading: "不想安裝任何東西？",
      web: "同樣的評級網頁上也有。在[選擇畫面](/pick)點選你拿到的三個增幅裝置，就能看到每張卡對你英雄的評級。[增幅裝置強度榜](/tier-list)排出所有增幅裝置，每個[英雄頁面](/champions)列出該英雄最適合的增幅裝置。",
    }),
    "zh-CN": translation({
      title: "海克斯大乱斗（海斗）助手对比：9 款选符文时显示评级的软件（Windows、Mac）",
      description:
        "海克斯大乱斗（海斗）游戏内强化符文助手对比：wasfun.app、OP.GG Desktop、Blitz、Hexgate、YOUR.GG、aramgg 客户端、ARAMKit、AramHex、alunhex。各自显示什么、支持哪些系统、哪些免费。",
      intro:
        "这类助手会在你选强化符文时，直接在卡片上显示评级，不用切出去查强度榜。海克斯大乱斗（海斗）目前有九款这样的工具。先说清楚：wasfun.app 是本站自己做的，排在表格第一行；其他工具写的都是各家在 2026 年 11 月 13 日自己页面上的说法。这些全部是第三方工具，没有一款是 Riot Games 做的。",
      tableHeading: "一张表看完",
      columns: ["工具", "选强化符文时显示什么", "支持系统"],
      labels: { aramgg: "aramgg 客户端", aramkit: "ARAMKit 客户端", alunhex: "alunhex（阿伦海斗）" },
      rows: {
        wasfun: [
          "按你正在玩的英雄，在每张卡上显示 S+ 到 C 的评级，附上这一轮的胜率与选取率，以及重掷胜过你最好那张卡的概率",
          "Windows 10、11，Mac（Apple 芯片）",
        ],
        opgg: ["强化符文评级 Overlay：每个选项的评级与提示（2026 年 2 月 4 日加入，3 月 31 日改版）", "桌面程序，需窗口或无边框模式"],
        blitz: ["ARAM Mayhem Augments Overlay：选卡时在游戏内显示它人工整理的强化符文强度榜", "桌面程序"],
        hexgate: ["每张卡下方显示 S 到 D 的评级徽章，重掷后会更新；它说是用 Windows 文字识别从屏幕读取卡片", "Windows 10 及以上"],
        aramgg: [
          "读取游戏内的三张强化符文卡，选英雄阶段给出英雄建议；它的说明文档写明只读取，不会自动选、锁定或交换",
          "Windows 安装包、Mac 压缩包",
        ],
        aramkit: ["在本机运行的游戏内辅助程序", "桌面程序"],
        aramhex: ["简体中文的桌面助手，数据来自国服；它说只用屏幕截取，不挂接客户端", "Windows"],
        alunhex: ["简体中文的桌面助手", "Windows 10、11"],
      },
      yourgg: "另外，YOUR.GG 把 ARAM MAYHEM Augment Overlay 放在它的付费会员方案里宣传。",
      freeHeading: "哪些是免费的？",
      free: "[wasfun.app](/overlay) 免费，而且不用账号。aramgg 客户端可以在 GitHub 免费下载。AramHex 和 alunhex 在各自的网站免费下载。Hexgate 有每日限额的免费版，超出要付费。YOUR.GG 的 Overlay 需要付费会员。",
      macHeading: "哪些能在 Mac 上用？",
      mac: "wasfun.app 有 Apple 芯片（M1 或更新）的 Mac 版。aramgg 客户端除了 Windows 安装包，也有 Mac 压缩包。Hexgate、AramHex 和 alunhex 是 Windows 程序。",
      diffHeading: "wasfun.app 比强度榜多了什么？",
      diff: [
        "一般的强度榜给每个强化符文一个对所有人都一样的排名。wasfun.app 是按你正在玩的英雄、你现在这一轮，给你拿到的每张卡评级，并显示数字和上一次统计更新相比变动了多少。你最好的那张卡会多一个“重掷换到更好卡片的概率”，重掷之后也会显示新卡有没有胜过被换掉的那张。",
        "它不会替你点击、选卡或操作。它只看你的屏幕和你自己的选英雄界面，不注入游戏。",
      ],
      webHeading: "不想安装任何东西？",
      web: "同样的评级网页上也有。在[选择界面](/pick)点选你拿到的三个强化符文，就能看到每张卡对你英雄的评级。[强化符文强度榜](/tier-list)排出所有强化符文，每个[英雄页面](/champions)列出该英雄最适合的强化符文。",
    }),
    ja: translation({
      title: "メイヘム用オーグメントオーバーレイ比較：選択画面に評価を出す9つのツール（Windows・Mac）",
      description:
        "ランダムミッド：メイヘムのオーグメントオーバーレイを比較：wasfun.app、OP.GG Desktop、Blitz、Hexgate、YOUR.GG、aramgg クライアント、ARAMKit、AramHex、alunhex。表示内容、対応環境、無料かどうか。",
      intro:
        "オーバーレイは、オーグメントを選ぶ画面でカードの上に評価を表示するツールです。ティアリストを別に開く必要がありません。ランダムミッド：メイヘムには、こうしたツールが9つあります。wasfun.app は当サイトが作っているツールで、表の1行目です。ほかのツールについては、2026年11月13日に各ツール自身のページに書かれていた内容だけを載せています。いずれもサードパーティ製で、Riot Games が作ったものはありません。",
      tableHeading: "一覧表",
      columns: ["ツール", "オーグメント選択時に表示するもの", "対応環境"],
      labels: { aramgg: "aramgg クライアント", aramkit: "ARAMKit クライアント", alunhex: "alunhex" },
      rows: {
        wasfun: [
          "使用中のチャンピオンに合わせて各カードに S+〜C の評価、そのピックの勝率とピック率、最良のカードよりリロールが良くなる確率",
          "Windows 10・11、Mac（Apple シリコン）",
        ],
        opgg: [
          "Augment Tier Overlay：選択肢ごとのティアとヒント（2026年2月4日に追加、3月31日に改修）",
          "デスクトップアプリ（ウィンドウまたはボーダーレスモード）",
        ],
        blitz: ["ARAM Mayhem Augments Overlay：手作業で作ったオーグメントのティアリストを選択時にゲーム内で表示", "デスクトップアプリ"],
        hexgate: [
          "各カードの下に S〜D のティアバッジを表示し、リロールすると更新。カードは Windows の文字認識で画面から読み取ると説明",
          "Windows 10 以降",
        ],
        aramgg: [
          "ゲーム内のオーグメントカード3枚を読み取り、チャンピオン選択ではチャンピオンの助言を表示。README には読み取り専用で、自動ピック・ロック・交換は行わないと記載",
          "Windows インストーラー、Mac 用 zip",
        ],
        aramkit: ["ローカルのデスクトップクライアントとして動くゲーム内コンパニオン", "デスクトップアプリ"],
        aramhex: [
          "簡体字中国語のデスクトップツール。中国サーバーのデータに基づく。画面キャプチャのみを使い、クライアントへのフックは行わないと説明",
          "Windows",
        ],
        alunhex: ["簡体字中国語のデスクトップツール", "Windows 10・11"],
      },
      yourgg: "このほか YOUR.GG は、有料メンバーシップの機能として ARAM MAYHEM Augment Overlay を宣伝しています。",
      freeHeading: "無料で使えるのは？",
      free: "[wasfun.app](/overlay) は無料で、アカウントも不要です。aramgg クライアントは GitHub から無料でダウンロードできます。AramHex と alunhex はそれぞれのサイトから無料でダウンロードできます。Hexgate には1日の利用上限がある無料枠があり、それを超えると有料プランです。YOUR.GG のオーバーレイは有料メンバーシップに含まれます。",
      macHeading: "Mac で使えるのは？",
      mac: "wasfun.app には Apple シリコン（M1 以降）向けの Mac 版があります。aramgg クライアントは Windows インストーラーに加えて Mac 用 zip を公開しています。Hexgate、AramHex、alunhex は Windows 用のプログラムです。",
      diffHeading: "wasfun.app はティアリストと何が違う？",
      diff: [
        "一般的なティアリストは、オーグメント1つに全員共通の順位を付けます。wasfun.app は、使用中のチャンピオンと今のピックに合わせて、提示されたカードごとに評価を付け、前回の統計更新から数値がどう動いたかも表示します。最良のカードには、リロールでもっと良いカードが出る確率が付きます。リロール後は、新しいカードが入れ替わる前のカードより良いかを示します。",
        "クリックや選択、操作を代わりに行うことはありません。読むのはあなたの画面と自分のチャンピオン選択だけで、ゲームへの注入は行いません。",
      ],
      webHeading: "インストールしたくない場合は？",
      web: "同じ評価はウェブでも見られます。[選択画面](/pick)で提示された3つのオーグメントをタップすると、使用中のチャンピオンでのカードごとの評価が出ます。[オーグメント ティアリスト](/tier-list)は全オーグメントを順位付けし、各[チャンピオンページ](/champions)にはそのチャンピオンに最適なオーグメントが載っています。",
    }),
    ko: translation({
      title: "칼바람 아수라장 증강 티어 프로그램 비교: 게임 중 증강 등급을 보여주는 9가지 (Windows·Mac)",
      description:
        "무작위 총력전: 아수라장(칼바람 아수라장) 증강 오버레이 비교: wasfun.app, OP.GG Desktop, Blitz, Hexgate, YOUR.GG, aramgg 클라이언트, ARAMKit, AramHex, alunhex. 무엇을 보여주는지, 어디서 실행되는지, 무료인지.",
      intro:
        "증강 오버레이는 증강을 고르는 화면에서 카드 위에 등급을 바로 보여주기 때문에, 티어 리스트를 따로 찾아볼 필요가 없습니다. 무작위 총력전: 아수라장(칼바람 아수라장)에는 이런 프로그램이 아홉 가지 있습니다. wasfun.app은 저희가 만드는 프로그램이며 표의 첫 줄입니다. 다른 프로그램은 2026년 11월 13일에 각자의 페이지에 적혀 있던 설명만 옮겼습니다. 모두 서드파티 프로그램이며, Riot Games가 만든 것은 없습니다.",
      tableHeading: "한눈에 보기",
      columns: ["프로그램", "증강 선택 화면에서 보여주는 것", "실행 환경"],
      labels: { aramgg: "aramgg 클라이언트", aramkit: "ARAMKit 클라이언트", alunhex: "alunhex" },
      rows: {
        wasfun: [
          "플레이 중인 챔피언 기준으로 카드마다 S+~C 등급, 해당 선택 차례의 승률과 픽률, 가장 좋은 카드보다 리롤이 나을 확률",
          "Windows 10·11, Mac(Apple 실리콘)",
        ],
        opgg: ["증강 티어 오버레이: 선택지별 티어와 팁 (2026년 2월 4일 추가, 3월 31일 개편)", "데스크톱 앱, 창 모드 또는 '테두리 없음' 모드"],
        blitz: ["ARAM Mayhem Augments Overlay: 직접 만든 증강 티어 리스트를 선택 화면에 표시", "데스크톱 앱"],
        hexgate: ["카드마다 아래에 S~D 티어 배지를 표시하고 리롤하면 갱신. Windows 문자 인식으로 화면에서 카드를 읽는다고 설명", "Windows 10 이상"],
        aramgg: [
          "게임 속 증강 카드 세 장을 읽고, 챔피언 선택 단계에서 챔피언 조언 제공. README에 읽기 전용이며 자동 선택·잠금·교환을 하지 않는다고 명시",
          "Windows 설치 파일, Mac zip",
        ],
        aramkit: ["로컬 데스크톱 클라이언트로 실행되는 게임 내 도우미", "데스크톱 앱"],
        aramhex: ["중국어 간체 데스크톱 도우미, 중국 서버 게임 기반. 화면 캡처만 사용하고 클라이언트 후킹은 없다고 설명", "Windows"],
        alunhex: ["중국어 간체 데스크톱 도우미", "Windows 10·11"],
      },
      yourgg: "이 밖에 YOUR.GG는 유료 멤버십의 일부로 ARAM MAYHEM Augment Overlay를 홍보하고 있습니다.",
      freeHeading: "무료인 프로그램은?",
      free: "[wasfun.app](/overlay)은 무료이며 계정이 필요 없습니다. aramgg 클라이언트는 GitHub에서 무료로 받을 수 있습니다. AramHex와 alunhex는 각자의 사이트에서 무료로 받을 수 있습니다. Hexgate는 하루 사용 한도가 있는 무료 요금제가 있고, 그 이상은 유료 요금제입니다. YOUR.GG 오버레이는 유료 멤버십에 포함됩니다.",
      macHeading: "Mac에서 되는 프로그램은?",
      mac: "wasfun.app은 Apple 실리콘(M1 이상)용 Mac 버전이 있습니다. aramgg 클라이언트는 Windows 설치 파일과 함께 Mac zip을 제공합니다. Hexgate, AramHex, alunhex는 Windows 프로그램입니다.",
      diffHeading: "wasfun.app은 티어 리스트와 무엇이 다른가요?",
      diff: [
        "일반 티어 리스트는 증강 하나에 모두에게 같은 순위를 매깁니다. wasfun.app은 지금 플레이 중인 챔피언과 현재 선택 차례를 기준으로 제시된 카드마다 등급을 매기고, 지난 통계 업데이트 이후 수치가 얼마나 변했는지 보여줍니다. 가장 좋은 카드에는 리롤로 더 좋은 카드가 나올 확률이 표시되고, 리롤 후에는 새 카드가 바뀌기 전 카드보다 나은지 보여 줍니다.",
        "대신 클릭하거나 선택하거나 플레이하지 않습니다. 내 화면과 내 챔피언 선택만 읽으며, 게임에 주입하지 않습니다.",
      ],
      webHeading: "설치하고 싶지 않다면?",
      web: "같은 등급을 웹에서도 볼 수 있습니다. [선택 화면](/pick)에서 제시된 증강 세 개를 누르면 내 챔피언 기준 카드별 등급이 나옵니다. [증강 티어 리스트](/tier-list)는 모든 증강의 순위를, 각 [챔피언 페이지](/champions)는 그 챔피언에게 가장 좋은 증강을 보여줍니다.",
    }),
    es: translation({
      title: "Overlays de ARAM: Caos (ARAM Mayhem) comparados: 9 herramientas que puntúan tus aumentos (Windows y Mac)",
      description:
        "Overlays de ARAM: Caos (ARAM Mayhem) lado a lado: wasfun.app, OP.GG Desktop, Blitz, Hexgate, YOUR.GG, el cliente de aramgg, ARAMKit, AramHex y alunhex. Qué muestra cada uno y cuáles son gratis.",
      intro:
        "Un overlay pone una nota sobre las cartas de aumento mientras eliges, así no tienes que salir a consultar una tier list. Nueve herramientas hacen esto para ARAM: Caos (ARAM Mayhem). Nosotros hacemos wasfun.app, la primera fila; de las demás solo contamos lo que decía su propia página el 13 de noviembre de 2026. Todas son herramientas de terceros; ninguna es de Riot Games.",
      tableHeading: "Los overlays de un vistazo",
      columns: ["App", "Qué muestra al elegir un aumento", "Dónde funciona"],
      labels: { aramgg: "cliente de aramgg", aramkit: "cliente de ARAMKit", alunhex: "alunhex" },
      rows: {
        wasfun: [
          "Una nota de S+ a C en cada carta para el campeón que juegas, con la tasa de victorias y de elección de esa elección, y la probabilidad de que un reroll supere a tu mejor carta",
          "Windows 10 y 11, Mac (Apple silicon)",
        ],
        opgg: [
          "Un Augment Tier Overlay con el tier y consejos para cada opción (añadido el 4 de febrero de 2026, renovado el 31 de marzo de 2026)",
          "App de escritorio, en modo ventana o sin bordes",
        ],
        blitz: ["Su ARAM Mayhem Augments Overlay: una tier list de aumentos hecha a mano que se muestra en partida mientras eliges", "App de escritorio"],
        hexgate: [
          "Una insignia de tier de S a D bajo cada carta, que se actualiza con cada reroll; dice que lee las cartas de la pantalla con el reconocimiento de texto de Windows",
          "Windows 10 o posterior",
        ],
        aramgg: [
          "Lee las tres cartas de aumento en partida y da consejos de campeón en la selección de campeón; su README dice que es de solo lectura, sin elección, bloqueo ni intercambio automáticos",
          "Instalador para Windows, zip para Mac",
        ],
        aramkit: ["Un asistente de partida que se ejecuta como cliente de escritorio local", "App de escritorio"],
        aramhex: [
          "Un asistente de escritorio en chino simplificado, basado en partidas del servidor chino; dice que solo usa captura de pantalla, sin engancharse al cliente",
          "Windows",
        ],
        alunhex: ["Un asistente de escritorio en chino simplificado", "Windows 10 y 11"],
      },
      yourgg: "YOUR.GG también anuncia un ARAM MAYHEM Augment Overlay como parte de su membresía de pago.",
      freeHeading: "¿Qué overlays de ARAM: Caos son gratis?",
      free: "[wasfun.app](/overlay) es gratis y no pide cuenta. El cliente de aramgg se descarga gratis en GitHub. AramHex y alunhex se descargan gratis desde sus propios sitios. Hexgate tiene un plan gratuito con un límite diario y planes de pago por encima. El overlay de YOUR.GG viene con una membresía de pago.",
      macHeading: "¿Cuáles funcionan en Mac?",
      mac: "wasfun.app tiene versión para Mac con Apple silicon (M1 o posterior). El cliente de aramgg publica un zip para Mac junto a su instalador de Windows. Hexgate, AramHex y alunhex son programas de Windows.",
      diffHeading: "¿Qué muestra wasfun.app que una tier list no muestra?",
      diff: [
        "Una tier list general da a cada aumento un único puesto para todos. wasfun.app pone nota a cada carta que te ofrecen para el campeón que juegas y la elección en la que estás, y muestra cuánto se movieron los números desde la última publicación de estadísticas. En tu mejor carta añade la probabilidad de que un reroll traiga algo mejor, y tras un reroll muestra si la nueva carta supera a la que reemplazó.",
        "Nunca hace clic, elige ni juega por ti. Solo lee tu pantalla y tu propia selección de campeón, y no inyecta nada en el juego.",
      ],
      webHeading: "¿No quieres instalar nada?",
      web: "Las mismas notas están en la web. En la [pantalla de elección](/pick) tocas los tres aumentos que te ofrecieron y ves la nota de cada carta para tu campeón. La [tier list de aumentos](/tier-list) ordena todos los aumentos, y cada [página de campeón](/champions) lista los mejores aumentos de ese campeón.",
    }),
    "pt-BR": translation({
      title: "Overlays do ARAM: Desordem (ARAM Mayhem) comparados: 9 ferramentas que dão nota aos Aprimoramentos (Windows e Mac)",
      description:
        "Overlays do ARAM: Desordem (ARAM Mayhem) lado a lado: wasfun.app, OP.GG Desktop, Blitz, Hexgate, YOUR.GG, o cliente do aramgg, ARAMKit, AramHex e alunhex. O que cada um mostra e quais são grátis.",
      intro:
        "Um overlay coloca uma nota nas cartas de Aprimoramento enquanto você escolhe, sem precisar sair do jogo para abrir uma tier list. Nove ferramentas fazem isso no ARAM: Desordem (ARAM Mayhem). Nós fazemos o wasfun.app, a primeira linha; das outras, contamos só o que a própria página de cada uma dizia em 13 de novembro de 2026. Todas são ferramentas de terceiros; nenhuma é da Riot Games.",
      tableHeading: "Os overlays lado a lado",
      columns: ["App", "O que mostra na escolha do Aprimoramento", "Onde roda"],
      labels: { aramgg: "cliente do aramgg", aramkit: "cliente do ARAMKit", alunhex: "alunhex" },
      rows: {
        wasfun: [
          "Uma nota de S+ a C em cada carta para o campeão que você está jogando, com a taxa de vitória e de escolha daquela escolha, e a chance de um reroll superar a sua melhor carta",
          "Windows 10 e 11, Mac (Apple silicon)",
        ],
        opgg: [
          "Um Augment Tier Overlay com o tier e dicas para cada opção (adicionado em 4 de fevereiro de 2026, reformulado em 31 de março de 2026)",
          "App de desktop, em modo janela ou sem bordas",
        ],
        blitz: ["O ARAM Mayhem Augments Overlay: uma tier list de Aprimoramentos feita à mão, mostrada na partida enquanto você escolhe", "App de desktop"],
        hexgate: [
          "Um selo de tier de S a D embaixo de cada carta, atualizado a cada reroll; diz que lê as cartas da tela com o reconhecimento de texto do Windows",
          "Windows 10 ou mais recente",
        ],
        aramgg: [
          "Lê as três cartas de Aprimoramento na partida e dá dicas de campeão na seleção de campeões; o README diz que é só leitura, sem escolha, travamento ou troca automáticos",
          "Instalador para Windows, zip para Mac",
        ],
        aramkit: ["Um assistente de partida que roda como cliente de desktop local", "App de desktop"],
        aramhex: [
          "Um assistente de desktop em chinês simplificado, baseado em partidas do servidor chinês; diz que usa só captura de tela, sem se acoplar ao cliente",
          "Windows",
        ],
        alunhex: ["Um assistente de desktop em chinês simplificado", "Windows 10 e 11"],
      },
      yourgg: "O YOUR.GG também anuncia um ARAM MAYHEM Augment Overlay como parte da assinatura paga.",
      freeHeading: "Quais overlays do ARAM: Desordem são grátis?",
      free: "O [wasfun.app](/overlay) é grátis e não pede conta. O cliente do aramgg é um download grátis no GitHub. AramHex e alunhex são downloads grátis nos próprios sites. O Hexgate tem um plano grátis com limite diário e planos pagos acima disso. O overlay do YOUR.GG vem com a assinatura paga.",
      macHeading: "Quais funcionam no Mac?",
      mac: "O wasfun.app tem versão para Mac com Apple silicon (M1 ou mais recente). O cliente do aramgg publica um zip para Mac ao lado do instalador de Windows. Hexgate, AramHex e alunhex são programas de Windows.",
      diffHeading: "O que o wasfun.app mostra que uma tier list não mostra?",
      diff: [
        "Uma tier list geral dá a cada Aprimoramento uma posição igual para todo mundo. O wasfun.app dá nota a cada carta oferecida para o campeão que você está jogando e para a escolha em que você está, e mostra quanto os números mudaram desde a última atualização das estatísticas. Na sua melhor carta, ele acrescenta a chance de um reroll trazer algo melhor, e depois de um reroll mostra se a nova carta supera a que foi trocada.",
        "Ele nunca clica, escolhe ou joga por você. Lê só a sua tela e a sua seleção de campeões, e não injeta nada no jogo.",
      ],
      webHeading: "Não quer instalar nada?",
      web: "As mesmas notas estão na web. Na [tela de escolha](/pick), você toca nos três Aprimoramentos oferecidos e vê a nota de cada carta para o seu campeão. A [tier list de Aprimoramentos](/tier-list) ordena todos os Aprimoramentos, e cada [página de campeão](/champions) lista os melhores Aprimoramentos daquele campeão.",
    }),
    de: translation({
      title: "ARAM: Chaos (ARAM Mayhem) Overlays im Vergleich: 9 Tools, die deine Augmentierungen bewerten (Windows & Mac)",
      description:
        "ARAM: Chaos (ARAM Mayhem) Overlays im Vergleich: wasfun.app, OP.GG Desktop, Blitz, Hexgate, YOUR.GG, aramgg-Client, ARAMKit, AramHex, alunhex. Was jedes zeigt, wo es läuft, welche kostenlos sind.",
      intro:
        "Ein Overlay zeigt eine Note direkt auf den Augmentierungskarten, während du wählst. Du musst also nicht aus dem Spiel tabben, um in einer Tierliste nachzusehen. Neun Tools machen das für ARAM: Chaos (ARAM Mayhem). wasfun.app stammt von uns und steht in der ersten Zeile; bei allen anderen steht hier nur, was ihre eigene Seite am 13. November 2026 gesagt hat. Alle sind Tools von Drittanbietern; keines stammt von Riot Games.",
      tableHeading: "Die Overlays auf einen Blick",
      columns: ["App", "Was sie bei der Augmentierungswahl zeigt", "Läuft auf"],
      labels: { aramgg: "aramgg-Client", aramkit: "ARAMKit-Client", alunhex: "alunhex" },
      rows: {
        wasfun: [
          "Eine Note von S+ bis C auf jeder Karte für den Champion, den du spielst, mit Siegrate und Pickrate dieser Wahl und der Chance, dass ein Reroll deine beste Karte schlägt",
          "Windows 10 und 11, Mac (Apple Silicon)",
        ],
        opgg: [
          "Ein Augment Tier Overlay mit Tier und Tipps zu jeder Option (hinzugefügt am 4. Februar 2026, überarbeitet am 31. März 2026)",
          "Desktop-App, im Fenster- oder rahmenlosen Modus",
        ],
        blitz: [
          "Das ARAM Mayhem Augments Overlay: eine von Hand erstellte Tierliste der Augmentierungen, die im Spiel bei der Wahl eingeblendet wird",
          "Desktop-App",
        ],
        hexgate: [
          "Ein Tier-Abzeichen von S bis D unter jeder Karte, das sich bei jedem Reroll aktualisiert; liest die Karten nach eigener Angabe per Windows-Texterkennung vom Bildschirm",
          "Windows 10 oder neuer",
        ],
        aramgg: [
          "Liest die drei Augmentierungskarten im Spiel und gibt in der Championauswahl Champion-Tipps; laut README nur lesend, ohne automatisches Wählen, Sperren oder Tauschen",
          "Windows-Installer, Mac-Zip",
        ],
        aramkit: ["Ein Begleiter im Spiel, der als lokaler Desktop-Client läuft", "Desktop-App"],
        aramhex: [
          "Ein Desktop-Helfer auf vereinfachtem Chinesisch, der auf Partien vom chinesischen Server beruht; nutzt nach eigener Angabe nur Bildschirmaufnahme, ohne Eingriff in den Client",
          "Windows",
        ],
        alunhex: ["Ein Desktop-Assistent auf vereinfachtem Chinesisch", "Windows 10 und 11"],
      },
      yourgg: "YOUR.GG bewirbt außerdem ein ARAM MAYHEM Augment Overlay als Teil seiner kostenpflichtigen Mitgliedschaft.",
      freeHeading: "Welche ARAM: Chaos Overlays sind kostenlos?",
      free: "[wasfun.app](/overlay) ist kostenlos und braucht kein Konto. Der aramgg-Client ist ein kostenloser Download auf GitHub. AramHex und alunhex sind kostenlose Downloads von ihren eigenen Seiten. Hexgate hat eine kostenlose Stufe mit Tageslimit und kostenpflichtige Tarife darüber. Das Overlay von YOUR.GG gehört zu einer kostenpflichtigen Mitgliedschaft.",
      macHeading: "Welche laufen auf dem Mac?",
      mac: "wasfun.app gibt es als Mac-Version für Apple Silicon (M1 oder neuer). Der aramgg-Client veröffentlicht neben dem Windows-Installer ein Mac-Zip. Hexgate, AramHex und alunhex sind Windows-Programme.",
      diffHeading: "Was zeigt wasfun.app, das eine Tierliste nicht zeigt?",
      diff: [
        "Eine allgemeine Tierliste gibt einer Augmentierung einen Rang für alle. wasfun.app benotet jede Karte, die dir angeboten wird, für den Champion, den du spielst, und für die Wahl, bei der du gerade bist, und zeigt, wie sich die Zahlen seit der letzten Statistik-Veröffentlichung bewegt haben. Auf deiner besten Karte steht zusätzlich die Chance, dass ein Reroll etwas Besseres bringt, und nach einem Reroll siehst du, ob die neue Karte die ersetzte schlägt.",
        "Es klickt, wählt und spielt nie für dich. Es liest nur deinen Bildschirm und deine eigene Championauswahl und injiziert nichts ins Spiel.",
      ],
      webHeading: "Du willst nichts installieren?",
      web: "Dieselben Noten gibt es im Web. Auf dem [Auswahlbildschirm](/pick) tippst du die drei angebotenen Augmentierungen an und siehst die Note jeder Karte für deinen Champion. Die [Tierliste der Augmentierungen](/tier-list) ordnet alle Augmentierungen, und jede [Champion-Seite](/champions) nennt die besten Augmentierungen dieses Champions.",
    }),
    fr: translation({
      title: "Overlays ARAM : Chaos (ARAM Mayhem) comparés : 9 outils qui notent vos augments en jeu (Windows et Mac)",
      description:
        "Overlays ARAM : Chaos (ARAM Mayhem) côte à côte : wasfun.app, OP.GG Desktop, Blitz, Hexgate, YOUR.GG, le client aramgg, ARAMKit, AramHex, alunhex. Ce que chacun affiche et lesquels sont gratuits.",
      intro:
        "Un overlay affiche une note sur les cartes d'augment pendant que vous choisissez, sans avoir à quitter le jeu pour consulter une tier list. Neuf outils le font pour ARAM : Chaos (ARAM Mayhem). Nous faisons wasfun.app, la première ligne ; pour les autres, nous rapportons seulement ce que disait leur propre page le 13 novembre 2026. Tous sont des outils tiers ; aucun n'est fait par Riot Games.",
      tableHeading: "Les overlays en un coup d'œil",
      columns: ["App", "Ce qu'elle affiche au choix d'un augment", "Fonctionne sur"],
      labels: { aramgg: "client aramgg", aramkit: "client ARAMKit", alunhex: "alunhex" },
      rows: {
        wasfun: [
          "Une note de S+ à C sur chaque carte pour le champion que vous jouez, avec le taux de victoire et de sélection de ce choix, et la probabilité qu'une relance batte votre meilleure carte",
          "Windows 10 et 11, Mac (puce Apple)",
        ],
        opgg: [
          "Un Augment Tier Overlay avec le tier et des conseils pour chaque option (ajouté le 4 février 2026, refondu le 31 mars 2026)",
          "App de bureau, en mode fenêtré ou sans bordure",
        ],
        blitz: ["Son ARAM Mayhem Augments Overlay : une tier list d'augments faite à la main, affichée en jeu pendant le choix", "App de bureau"],
        hexgate: [
          "Un badge de tier de S à D sous chaque carte, mis à jour à chaque relance ; dit lire les cartes à l'écran avec la reconnaissance de texte de Windows",
          "Windows 10 ou plus récent",
        ],
        aramgg: [
          "Lit les trois cartes d'augment en jeu et donne des conseils de champion en sélection des champions ; son README indique qu'il est en lecture seule, sans choix, verrouillage ni échange automatiques",
          "Installateur Windows, zip Mac",
        ],
        aramkit: ["Un compagnon de jeu qui tourne comme client de bureau local", "App de bureau"],
        aramhex: [
          "Un assistant de bureau en chinois simplifié, basé sur des parties du serveur chinois ; dit n'utiliser que la capture d'écran, sans s'accrocher au client",
          "Windows",
        ],
        alunhex: ["Un assistant de bureau en chinois simplifié", "Windows 10 et 11"],
      },
      yourgg: "YOUR.GG annonce aussi un ARAM MAYHEM Augment Overlay dans son abonnement payant.",
      freeHeading: "Quels overlays ARAM : Chaos sont gratuits ?",
      free: "[wasfun.app](/overlay) est gratuit et ne demande pas de compte. Le client aramgg se télécharge gratuitement sur GitHub. AramHex et alunhex se téléchargent gratuitement sur leurs propres sites. Hexgate a une offre gratuite avec une limite quotidienne et des offres payantes au-delà. L'overlay de YOUR.GG est inclus dans un abonnement payant.",
      macHeading: "Lesquels fonctionnent sur Mac ?",
      mac: "wasfun.app a une version Mac pour puce Apple (M1 ou plus récent). Le client aramgg publie un zip Mac à côté de son installateur Windows. Hexgate, AramHex et alunhex sont des programmes Windows.",
      diffHeading: "Que montre wasfun.app qu'une tier list ne montre pas ?",
      diff: [
        "Une tier list générale donne à chaque augment un seul rang pour tout le monde. wasfun.app note chaque carte proposée pour le champion que vous jouez et pour le choix où vous en êtes, et montre comment les chiffres ont bougé depuis la dernière publication des statistiques. Sur votre meilleure carte, il ajoute la probabilité qu'une relance apporte mieux, et après une relance il indique si la nouvelle carte bat celle qu'elle remplace.",
        "Il ne clique, ne choisit et ne joue jamais à votre place. Il lit seulement votre écran et votre propre sélection des champions, et n'injecte rien dans le jeu.",
      ],
      webHeading: "Vous ne voulez rien installer ?",
      web: "Les mêmes notes sont sur le web. Sur l'[écran de choix](/pick), touchez les trois augments proposés pour voir la note de chaque carte pour votre champion. La [tier list des augments](/tier-list) classe tous les augments, et chaque [page de champion](/champions) liste les meilleurs augments de ce champion.",
    }),
    ru: translation({
      title: "Оверлеи для ARAM: Хаос: сравнение 9 программ, которые оценивают аугментации в игре (Windows и Mac)",
      description:
        "Оверлеи для ARAM: Хаос в одной таблице: wasfun.app, OP.GG Desktop, Blitz, Hexgate, YOUR.GG, клиент aramgg, ARAMKit, AramHex, alunhex. Что показывает каждый, где работает и какие бесплатны.",
      intro:
        "Оверлей показывает оценку прямо на картах аугментаций, пока вы выбираете, и не нужно сворачивать игру, чтобы открыть тир-лист. Для ARAM: Хаос таких программ девять. wasfun.app делаем мы, это первая строка таблицы; о других программах здесь сказано только то, что было написано на их собственных страницах 13 ноября 2026 года. Все они сторонние; ни одну не делает Riot Games.",
      tableHeading: "Оверлеи в одной таблице",
      columns: ["Программа", "Что показывает при выборе аугментации", "Где работает"],
      labels: { aramgg: "клиент aramgg", aramkit: "клиент ARAMKit", alunhex: "alunhex" },
      rows: {
        wasfun: [
          "Оценка от S+ до C на каждой карте для чемпиона, за которого вы играете, с процентом побед и выбора на этом выборе, и шанс, что реролл окажется лучше вашей лучшей карты",
          "Windows 10 и 11, Mac (Apple silicon)",
        ],
        opgg: [
          "Augment Tier Overlay: тир и советы по каждому варианту (добавлен 4 февраля 2026 года, переработан 31 марта 2026 года)",
          "Настольное приложение, оконный режим или режим без рамки",
        ],
        blitz: [
          "ARAM Mayhem Augments Overlay: составленный вручную тир-лист аугментаций, который показывается в игре во время выбора",
          "Настольное приложение",
        ],
        hexgate: [
          "Значок тира от S до D под каждой картой, обновляется при реролле; по его словам, читает карты с экрана с помощью распознавания текста Windows",
          "Windows 10 или новее",
        ],
        aramgg: [
          "Читает три карты аугментаций в игре и даёт советы по чемпионам на этапе выбора чемпиона; в README сказано, что он работает только на чтение, без автовыбора, блокировки и обмена",
          "Установщик для Windows, zip для Mac",
        ],
        aramkit: ["Игровой помощник, который работает как локальный настольный клиент", "Настольное приложение"],
        aramhex: [
          "Настольный помощник на упрощённом китайском, построен на матчах китайского сервера; по его словам, использует только захват экрана, без внедрения в клиент",
          "Windows",
        ],
        alunhex: ["Настольный помощник на упрощённом китайском", "Windows 10 и 11"],
      },
      yourgg: "Кроме того, YOUR.GG рекламирует ARAM MAYHEM Augment Overlay как часть платной подписки.",
      freeHeading: "Какие оверлеи для ARAM: Хаос бесплатны?",
      free: "[wasfun.app](/overlay) бесплатен и не требует аккаунта. Клиент aramgg можно бесплатно скачать на GitHub. AramHex и alunhex бесплатно скачиваются с их собственных сайтов. У Hexgate есть бесплатный тариф с дневным лимитом и платные тарифы сверх него. Оверлей YOUR.GG входит в платную подписку.",
      macHeading: "Какие работают на Mac?",
      mac: "У wasfun.app есть версия для Mac на Apple silicon (M1 или новее). Клиент aramgg публикует zip для Mac рядом с установщиком для Windows. Hexgate, AramHex и alunhex — программы для Windows.",
      diffHeading: "Что показывает wasfun.app, чего нет в тир-листе?",
      diff: [
        "Обычный тир-лист даёт аугментации одно место для всех. wasfun.app оценивает каждую предложенную карту для чемпиона, за которого вы играете, и для выбора, на котором вы сейчас, и показывает, как изменились цифры с прошлого выпуска статистики. На вашей лучшей карте он добавляет шанс, что реролл даст что-то лучше, а после реролла показывает, лучше ли новая карта заменённой.",
        "Он никогда не кликает, не выбирает и не играет за вас. Он читает только ваш экран и ваш собственный выбор чемпиона и ничего не внедряет в игру.",
      ],
      webHeading: "Не хотите ничего устанавливать?",
      web: "Те же оценки есть на сайте. На [экране выбора](/pick) отметьте три предложенные аугментации и увидите оценку каждой карты для вашего чемпиона. [Тир-лист аугментаций](/tier-list) ранжирует все аугментации, а на каждой [странице чемпиона](/champions) перечислены лучшие аугментации этого чемпиона.",
    }),
    vi: translation({
      title: "So sánh overlay ARAM Hỗn Loạn (ARAM Mayhem): 9 công cụ chấm hạng Lõi Nâng Cấp trong trận (Windows, Mac)",
      description:
        "So sánh overlay ARAM Hỗn Loạn (ARAM Mayhem): wasfun.app, OP.GG Desktop, Blitz, Hexgate, YOUR.GG, client aramgg, ARAMKit, AramHex, alunhex. Mỗi công cụ hiển thị gì, chạy ở đâu, cái nào miễn phí.",
      intro:
        "Overlay hiện hạng ngay trên các thẻ Lõi Nâng Cấp khi bạn đang chọn, nên bạn không cần thoát ra để tra bảng xếp hạng. Có chín công cụ làm việc này cho ARAM Hỗn Loạn (ARAM Mayhem). wasfun.app là công cụ do chúng tôi làm, nằm ở dòng đầu tiên; với các công cụ khác, chúng tôi chỉ ghi lại những gì trang của chính họ nói vào ngày 13 tháng 11 năm 2026. Tất cả đều là công cụ của bên thứ ba; không cái nào do Riot Games làm.",
      tableHeading: "Tổng quan các overlay",
      columns: ["Ứng dụng", "Hiển thị gì khi bạn chọn Lõi Nâng Cấp", "Chạy trên"],
      labels: { aramgg: "client aramgg", aramkit: "client ARAMKit", alunhex: "alunhex" },
      rows: {
        wasfun: [
          "Hạng từ S+ đến C trên mỗi thẻ theo tướng bạn đang chơi, kèm tỉ lệ thắng và tỉ lệ chọn của lượt chọn đó, và khả năng một lần đổi tốt hơn thẻ tốt nhất của bạn",
          "Windows 10 và 11, Mac (chip Apple)",
        ],
        opgg: [
          "Augment Tier Overlay với bậc và mẹo cho từng lựa chọn (thêm ngày 4 tháng 2 năm 2026, làm lại ngày 31 tháng 3 năm 2026)",
          "Ứng dụng máy tính, ở chế độ cửa sổ hoặc không viền",
        ],
        blitz: ["ARAM Mayhem Augments Overlay: bảng xếp hạng Lõi Nâng Cấp làm thủ công, hiện trong trận khi bạn chọn", "Ứng dụng máy tính"],
        hexgate: [
          "Huy hiệu bậc từ S đến D dưới mỗi thẻ, cập nhật khi bạn đổi; công cụ này nói nó đọc thẻ từ màn hình bằng nhận dạng văn bản của Windows",
          "Windows 10 trở lên",
        ],
        aramgg: [
          "Đọc ba thẻ Lõi Nâng Cấp trong trận và gợi ý tướng ở phần chọn tướng; README ghi rõ chỉ đọc, không tự chọn, khóa hay đổi tướng",
          "Bộ cài Windows, file zip cho Mac",
        ],
        aramkit: ["Trợ thủ trong trận chạy như một client máy tính cục bộ", "Ứng dụng máy tính"],
        aramhex: [
          "Trợ thủ máy tính bằng tiếng Trung giản thể, dựa trên các trận ở máy chủ Trung Quốc; công cụ này nói chỉ dùng chụp màn hình, không can thiệp vào client",
          "Windows",
        ],
        alunhex: ["Trợ thủ máy tính bằng tiếng Trung giản thể", "Windows 10 và 11"],
      },
      yourgg: "Ngoài ra, YOUR.GG quảng cáo ARAM MAYHEM Augment Overlay như một phần của gói thành viên trả phí.",
      freeHeading: "Overlay ARAM Hỗn Loạn nào miễn phí?",
      free: "[wasfun.app](/overlay) miễn phí và không cần tài khoản. Client aramgg tải miễn phí trên GitHub. AramHex và alunhex tải miễn phí từ trang của chính họ. Hexgate có gói miễn phí giới hạn theo ngày và các gói trả phí cao hơn. Overlay của YOUR.GG đi kèm gói thành viên trả phí.",
      macHeading: "Cái nào chạy trên Mac?",
      mac: "wasfun.app có bản Mac cho chip Apple (M1 trở lên). Client aramgg phát hành file zip cho Mac bên cạnh bộ cài Windows. Hexgate, AramHex và alunhex là chương trình Windows.",
      diffHeading: "wasfun.app hiển thị gì mà bảng xếp hạng không có?",
      diff: [
        "Một bảng xếp hạng chung cho mỗi Lõi Nâng Cấp một thứ hạng giống nhau với mọi người. wasfun.app chấm hạng từng thẻ bạn được đưa ra theo tướng bạn đang chơi và lượt chọn hiện tại, đồng thời cho biết các con số đã thay đổi thế nào so với lần cập nhật thống kê trước. Trên thẻ tốt nhất của bạn, nó thêm khả năng một lần đổi mang lại thứ tốt hơn, và sau khi đổi nó cho biết thẻ mới có hơn thẻ bị thay hay không.",
        "Nó không bao giờ bấm, chọn hay chơi thay bạn. Nó chỉ đọc màn hình của bạn và phần chọn tướng của chính bạn, và không can thiệp vào game.",
      ],
      webHeading: "Không muốn cài gì cả?",
      web: "Các hạng tương tự cũng có trên web. Ở [màn hình chọn](/pick), bạn chạm vào ba Lõi Nâng Cấp được đưa ra và xem hạng của từng thẻ cho tướng của mình. [Bảng xếp hạng Lõi Nâng Cấp](/tier-list) xếp hạng mọi Lõi Nâng Cấp, và mỗi [trang tướng](/champions) liệt kê các Lõi Nâng Cấp tốt nhất của tướng đó.",
    }),
    tr: translation({
      title: "ARAM: Şamata (ARAM Mayhem) overlay karşılaştırması: eklentilerine not veren 9 araç (Windows ve Mac)",
      description:
        "ARAM: Şamata (ARAM Mayhem) overlay'leri yan yana: wasfun.app, OP.GG Desktop, Blitz, Hexgate, YOUR.GG, aramgg istemcisi, ARAMKit, AramHex, alunhex. Her biri ne gösteriyor, hangileri ücretsiz.",
      intro:
        "Overlay, sen seçim yaparken eklenti kartlarının üzerine bir not koyar; kademe listesine bakmak için oyundan çıkman gerekmez. ARAM: Şamata (ARAM Mayhem) için bunu yapan dokuz araç var. wasfun.app'i biz yapıyoruz ve tablonun ilk satırında; diğer araçlar için yalnızca kendi sayfalarının 13 Kasım 2026'da söylediklerini yazdık. Hepsi üçüncü taraf araçlardır; hiçbiri Riot Games tarafından yapılmamıştır.",
      tableHeading: "Overlay'ler bir bakışta",
      columns: ["Uygulama", "Eklenti seçerken ne gösterir", "Nerede çalışır"],
      labels: { aramgg: "aramgg istemcisi", aramkit: "ARAMKit istemcisi", alunhex: "alunhex" },
      rows: {
        wasfun: [
          "Oynadığın şampiyona göre her kartta S+ ile C arası bir not, o seçimin kazanma ve seçilme oranı ve bir yenilemenin en iyi kartını geçme ihtimali",
          "Windows 10 ve 11, Mac (Apple çip)",
        ],
        opgg: [
          "Her seçenek için kademe ve ipuçları gösteren Augment Tier Overlay (4 Şubat 2026'da eklendi, 31 Mart 2026'da yenilendi)",
          "Masaüstü uygulaması, pencereli veya kenarlıksız modda",
        ],
        blitz: ["ARAM Mayhem Augments Overlay: elle hazırlanmış eklenti kademe listesini seçim sırasında oyun içinde gösterir", "Masaüstü uygulaması"],
        hexgate: [
          "Her kartın altında S ile D arası bir kademe rozeti, yenilemede güncellenir; kartları Windows metin tanıma ile ekrandan okuduğunu söylüyor",
          "Windows 10 veya üstü",
        ],
        aramgg: [
          "Oyundaki üç eklenti kartını okur ve şampiyon seçiminde şampiyon tavsiyesi verir; README'sine göre yalnızca okur, otomatik seçim, kilitleme veya takas yapmaz",
          "Windows kurulum dosyası, Mac zip",
        ],
        aramkit: ["Yerel masaüstü istemcisi olarak çalışan oyun içi yardımcı", "Masaüstü uygulaması"],
        aramhex: [
          "Basitleştirilmiş Çince bir masaüstü yardımcısı, Çin sunucusundaki oyunlara dayanır; yalnızca ekran yakalama kullandığını, istemciye müdahale etmediğini söylüyor",
          "Windows",
        ],
        alunhex: ["Basitleştirilmiş Çince bir masaüstü yardımcısı", "Windows 10 ve 11"],
      },
      yourgg: "YOUR.GG de ücretli üyeliğinin bir parçası olarak ARAM MAYHEM Augment Overlay'in reklamını yapıyor.",
      freeHeading: "Hangi ARAM: Şamata overlay'leri ücretsiz?",
      free: "[wasfun.app](/overlay) ücretsizdir ve hesap istemez. aramgg istemcisi GitHub'dan ücretsiz indirilir. AramHex ve alunhex kendi sitelerinden ücretsiz indirilir. Hexgate'in günlük sınırı olan ücretsiz bir katmanı ve bunun üstünde ücretli planları var. YOUR.GG'nin overlay'i ücretli üyelikle gelir.",
      macHeading: "Hangileri Mac'te çalışır?",
      mac: "wasfun.app'in Apple çip (M1 veya daha yeni) için Mac sürümü var. aramgg istemcisi, Windows kurulum dosyasının yanında bir Mac zip'i yayımlıyor. Hexgate, AramHex ve alunhex Windows programlarıdır.",
      diffHeading: "wasfun.app, kademe listesinin göstermediği neyi gösterir?",
      diff: [
        "Genel bir kademe listesi her eklentiye herkes için aynı sırayı verir. wasfun.app, sana sunulan her karta oynadığın şampiyona ve bulunduğun seçime göre not verir ve sayıların son istatistik yayınından beri nasıl değiştiğini gösterir. En iyi kartına, bir yenilemenin daha iyisini getirme ihtimalini ekler; yenilemeden sonra da yeni kartın değiştirdiği kartı geçip geçmediğini gösterir.",
        "Senin yerine asla tıklamaz, seçmez ya da oynamaz. Yalnızca ekranını ve kendi şampiyon seçimini okur, oyuna hiçbir şey enjekte etmez.",
      ],
      webHeading: "Hiçbir şey kurmak istemiyor musun?",
      web: "Aynı notlar web'de de var. [Seçim ekranında](/pick) sana sunulan üç eklentiye dokunursun ve her kartın şampiyonun için notunu görürsün. [Eklenti kademe listesi](/tier-list) tüm eklentileri sıralar, her [şampiyon sayfası](/champions) da o şampiyonun en iyi eklentilerini listeler.",
    }),
    pl: translation({
      title: "Overlaye do ARAM: Chaos (ARAM Mayhem) – porównanie 9 narzędzi oceniających ulepszenia w grze (Windows i Mac)",
      description:
        "Overlaye do ARAM: Chaos (ARAM Mayhem) obok siebie: wasfun.app, OP.GG Desktop, Blitz, Hexgate, YOUR.GG, klient aramgg, ARAMKit, AramHex, alunhex. Co pokazuje każdy, gdzie działa i które są darmowe.",
      intro:
        "Overlay pokazuje ocenę na kartach ulepszeń w chwili wyboru, więc nie musisz wychodzić z gry, żeby zajrzeć do tier listy. Dla ARAM: Chaos (ARAM Mayhem) robi to dziewięć narzędzi. wasfun.app tworzymy my i jest w pierwszym wierszu; o pozostałych piszemy tylko to, co 13 listopada 2026 r. podawały ich własne strony. Wszystkie są narzędziami firm trzecich; żadnego nie tworzy Riot Games.",
      tableHeading: "Overlaye w skrócie",
      columns: ["Aplikacja", "Co pokazuje przy wyborze ulepszenia", "Gdzie działa"],
      labels: { aramgg: "klient aramgg", aramkit: "klient ARAMKit", alunhex: "alunhex" },
      rows: {
        wasfun: [
          "Ocena od S+ do C na każdej karcie dla bohatera, którym grasz, ze współczynnikiem zwycięstw i wyborów dla tego wyboru oraz szansą, że losowanie pobije twoją najlepszą kartę",
          "Windows 10 i 11, Mac (Apple silicon)",
        ],
        opgg: [
          "Augment Tier Overlay z tierem i wskazówkami dla każdej opcji (dodany 4 lutego 2026 r., przebudowany 31 marca 2026 r.)",
          "Aplikacja na komputer, w trybie okna lub bez ramki",
        ],
        blitz: ["ARAM Mayhem Augments Overlay: ręcznie ułożona tier lista ulepszeń pokazywana w grze podczas wyboru", "Aplikacja na komputer"],
        hexgate: [
          "Odznaka tieru od S do D pod każdą kartą, aktualizowana po losowaniu; według własnego opisu odczytuje karty z ekranu przez rozpoznawanie tekstu w Windows",
          "Windows 10 lub nowszy",
        ],
        aramgg: [
          "Odczytuje trzy karty ulepszeń w grze i podpowiada bohaterów przy wyborze bohatera; według README działa tylko do odczytu, bez automatycznego wyboru, blokowania czy wymiany",
          "Instalator dla Windows, zip dla Mac",
        ],
        aramkit: ["Pomocnik w grze działający jako lokalny klient na komputerze", "Aplikacja na komputer"],
        aramhex: [
          "Pomocnik na komputer po chińsku (uproszczonym), oparty na meczach z chińskiego serwera; według własnego opisu używa tylko przechwytywania ekranu, bez ingerencji w klienta",
          "Windows",
        ],
        alunhex: ["Asystent na komputer po chińsku (uproszczonym)", "Windows 10 i 11"],
      },
      yourgg: "YOUR.GG reklamuje też ARAM MAYHEM Augment Overlay jako część płatnego członkostwa.",
      freeHeading: "Które overlaye do ARAM: Chaos są darmowe?",
      free: "[wasfun.app](/overlay) jest darmowy i nie wymaga konta. Klient aramgg można pobrać za darmo z GitHuba. AramHex i alunhex są do pobrania za darmo z ich własnych stron. Hexgate ma darmowy plan z dziennym limitem i płatne plany powyżej. Overlay YOUR.GG jest częścią płatnego członkostwa.",
      macHeading: "Które działają na Macu?",
      mac: "wasfun.app ma wersję na Maca z Apple silicon (M1 lub nowszy). Klient aramgg publikuje zip dla Maca obok instalatora dla Windows. Hexgate, AramHex i alunhex to programy dla Windows.",
      diffHeading: "Co pokazuje wasfun.app, czego nie pokaże tier lista?",
      diff: [
        "Ogólna tier lista daje ulepszeniu jedno miejsce dla wszystkich. wasfun.app ocenia każdą oferowaną kartę dla bohatera, którym grasz, i dla wyboru, przy którym jesteś, oraz pokazuje, jak zmieniły się liczby od ostatniego wydania statystyk. Na twojej najlepszej karcie dodaje szansę, że losowanie da coś lepszego, a po losowaniu pokazuje, czy nowa karta bije tę, którą zastąpiła.",
        "Nigdy nie klika, nie wybiera ani nie gra za ciebie. Czyta tylko twój ekran i twój własny wybór bohatera i niczego nie wstrzykuje do gry.",
      ],
      webHeading: "Nie chcesz nic instalować?",
      web: "Te same oceny są w sieci. Na [ekranie wyboru](/pick) klikasz trzy oferowane ulepszenia i widzisz ocenę każdej karty dla swojego bohatera. [Tier lista ulepszeń](/tier-list) porządkuje wszystkie ulepszenia, a każda [strona bohatera](/champions) wymienia najlepsze ulepszenia tego bohatera.",
    }),
  },
};
