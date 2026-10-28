// The setup guide's words, in the languages the client reads cards in. Each
// language sits in one block so a native speaker can check it in one read.
// zh-TW is read by the owner; zh-CN, ja and ko are machine-written and wait
// for a native read.

export const GUIDE_LANGUAGES = ["en", "zh-TW", "zh-CN", "ja", "ko"] as const;
export type GuideLanguage = (typeof GUIDE_LANGUAGES)[number];

/** The languages the card reader tells apart (the keys of `languages`). */
export type CardLanguage = "zh-TW" | "zh-CN" | "ja" | "ko" | "en";

export interface GuideStrings {
  title: string;
  allSet: string;
  fixThese: string;
  checking: string;
  close: string;
  /** Stands for `{language}` when the client's language is not known. */
  anyLanguage: string;
  /** The names Windows' language list shows for the card languages. */
  languages: Record<CardLanguage, string>;
  /** Per check: `name` before it is known, `ok` once it passes, `title` and the rest while it fails. */
  windowMode: { name: string; ok: string; title: string; why: string; steps: string[]; unknown: string };
  /** `{language}` stands for the client's own tag, such as de_DE. */
  clientLanguage: { name: string; ok: string; title: string; why: string; steps: string[] };
  /** `{language}` stands for one of `languages`. */
  ocr: { name: string; ok: string; title: string; titleAny: string; why: string; steps: string[]; open: string };
  screenRecording: { name: string; ok: string; title: string; why: string; steps: string[] };
}

export const STRINGS: Record<GuideLanguage, GuideStrings> = {
  en: {
    title: "Get wasfun.lol ready",
    allSet: "All set. Start a game and the grades appear on the augment screen.",
    fixThese: "Fix the items marked below. This list updates by itself.",
    checking: "Checking…",
    close: "Close",
    anyLanguage: "the language League is set to",
    languages: {
      "zh-TW": "Chinese (Traditional, Taiwan)",
      "zh-CN": "Chinese (Simplified, China)",
      ja: "Japanese",
      ko: "Korean",
      en: "English",
    },
    windowMode: {
      name: "League screen mode",
      ok: "League's screen mode works with the overlay",
      title: "League is in Fullscreen",
      why: "The overlay can only draw over Borderless or Windowed mode.",
      steps: [
        "In the League client, click the gear icon and open Game. (In a game: press Esc and open Video.)",
        "Set Window Mode to Borderless.",
      ],
      unknown: "Start League once so its screen mode can be read.",
    },
    clientLanguage: {
      name: "League language",
      ok: "League's language is one the overlay reads",
      title: "League's language ({language}) is not supported yet",
      why: "Augment names are matched in English, 繁體中文, 简体中文, 日本語 and 한국어 only.",
      steps: [
        "Open the League client's settings (gear icon), then General.",
        "Set Language to English, or one of the others above. League restarts.",
      ],
    },
    ocr: {
      name: "Text recognition",
      ok: "Text recognition works for the game's language",
      title: "Windows needs the {language} text-recognition pack",
      titleAny: "Windows needs a text-recognition language pack",
      why: "The overlay reads the augment cards from the screen, and Windows reads text only in languages it has installed.",
      steps: [
        "Click “Open language settings” below.",
        "Add {language}, or open it if it is already in the list, and let it finish installing (needs internet).",
        "If a text-recognition (OCR) option is listed for it, keep that ticked.",
      ],
      open: "Open language settings",
    },
    screenRecording: {
      name: "Screen Recording",
      ok: "Screen Recording is on",
      title: "Screen Recording is off",
      why: "Without it the overlay cannot read the augment cards.",
      steps: [
        "Open System Settings, then Privacy & Security, then Screen Recording.",
        "Switch on wasfun.lol, then reopen the app.",
      ],
    },
  },
  "zh-TW": {
    title: "完成 wasfun.lol 設定",
    allSet: "設定完成。開始一場遊戲，增幅裝置畫面就會顯示評級。",
    fixThese: "請處理下方標示的項目，清單會自動更新。",
    checking: "檢查中…",
    close: "關閉",
    anyLanguage: "英雄聯盟的顯示語言",
    languages: {
      "zh-TW": "中文 (繁體，台灣)",
      "zh-CN": "中文 (簡體，中國)",
      ja: "日文",
      ko: "韓文",
      en: "英文",
    },
    windowMode: {
      name: "英雄聯盟畫面模式",
      ok: "英雄聯盟的畫面模式可以使用覆蓋層",
      title: "英雄聯盟目前是全螢幕",
      why: "覆蓋層只能顯示在「無邊框」或「視窗」模式上方。",
      steps: [
        "在英雄聯盟用戶端點齒輪圖示，開啟「遊戲」。（遊戲中：按 Esc，開啟「影像」。）",
        "把「視窗模式」改成「無邊框」。",
      ],
      unknown: "請先啟動一次英雄聯盟，才能讀取畫面模式。",
    },
    clientLanguage: {
      name: "英雄聯盟語言",
      ok: "英雄聯盟的語言可以使用",
      title: "英雄聯盟的語言（{language}）目前尚未支援",
      why: "增幅裝置名稱目前只能比對英文、繁體中文、簡體中文、日文與韓文。",
      steps: [
        "開啟英雄聯盟用戶端的設定（齒輪圖示），進入「一般」。",
        "把「語言」改成英文，或上述其他語言。英雄聯盟會重新啟動。",
      ],
    },
    ocr: {
      name: "文字辨識",
      ok: "文字辨識已可用於遊戲語言",
      title: "Windows 需要{language}文字辨識語言套件",
      titleAny: "Windows 需要文字辨識語言套件",
      why: "覆蓋層是從畫面讀取增幅裝置卡片，而 Windows 只能辨識已安裝語言的文字。",
      steps: [
        "點下方的「開啟語言設定」。",
        "新增{language}（已在清單中就點開它），等安裝完成（需要網路）。",
        "如果列出「文字辨識 (OCR)」選項，請保持勾選。",
      ],
      open: "開啟語言設定",
    },
    screenRecording: {
      name: "螢幕錄製",
      ok: "螢幕錄製已開啟",
      title: "螢幕錄製未開啟",
      why: "沒有這個權限，就無法讀取增幅裝置卡片。",
      steps: [
        "開啟「系統設定」，進入「隱私權與安全性」，再選「螢幕錄製」。",
        "開啟 wasfun.lol 的開關，然後重新開啟本程式。",
      ],
    },
  },
  "zh-CN": {
    title: "完成 wasfun.lol 设置",
    allSet: "设置完成。开始一局游戏，强化选择界面就会显示评级。",
    fixThese: "请处理下方标出的项目，列表会自动更新。",
    checking: "检查中…",
    close: "关闭",
    anyLanguage: "英雄联盟的显示语言",
    languages: {
      "zh-TW": "中文(繁体，台湾)",
      "zh-CN": "中文(简体，中国)",
      ja: "日语",
      ko: "韩语",
      en: "英语",
    },
    windowMode: {
      name: "英雄联盟屏幕模式",
      ok: "英雄联盟的屏幕模式可以使用覆盖层",
      title: "英雄联盟当前是全屏",
      why: "覆盖层只能显示在“无边框”或“窗口”模式上方。",
      steps: [
        "在英雄联盟客户端点击齿轮图标，打开“游戏”。（游戏中：按 Esc，打开“视频”。）",
        "把“窗口模式”改为“无边框”。",
      ],
      unknown: "请先启动一次英雄联盟，才能读取屏幕模式。",
    },
    clientLanguage: {
      name: "英雄联盟语言",
      ok: "英雄联盟的语言可以使用",
      title: "英雄联盟的语言（{language}）暂不支持",
      why: "强化名称目前只能匹配英文、繁体中文、简体中文、日文和韩文。",
      steps: [
        "打开英雄联盟客户端的设置（齿轮图标），进入“通用”。",
        "把“语言”改为英文，或上述其他语言。英雄联盟会重新启动。",
      ],
    },
    ocr: {
      name: "文字识别",
      ok: "文字识别已可用于游戏语言",
      title: "Windows 需要{language}文字识别语言包",
      titleAny: "Windows 需要文字识别语言包",
      why: "覆盖层从屏幕上读取强化卡片，而 Windows 只能识别已安装语言的文字。",
      steps: [
        "点击下方的“打开语言设置”。",
        "添加{language}（已在列表中就点开它），等待安装完成（需要联网）。",
        "如果列出“文字识别 (OCR)”选项，请保持勾选。",
      ],
      open: "打开语言设置",
    },
    screenRecording: {
      name: "屏幕录制",
      ok: "屏幕录制已开启",
      title: "屏幕录制未开启",
      why: "没有这个权限，就无法读取强化卡片。",
      steps: [
        "打开“系统设置”，进入“隐私与安全性”，再选“屏幕录制”。",
        "打开 wasfun.lol 的开关，然后重新打开本程序。",
      ],
    },
  },
  ja: {
    title: "wasfun.lol のセットアップ",
    allSet: "準備完了です。ゲームを始めると、オーグメント選択画面にグレードが表示されます。",
    fixThese: "下で印の付いた項目を直してください。この一覧は自動で更新されます。",
    checking: "確認中…",
    close: "閉じる",
    anyLanguage: "League の表示言語",
    languages: {
      "zh-TW": "中国語 (繁体字、台湾)",
      "zh-CN": "中国語 (簡体字、中国)",
      ja: "日本語",
      ko: "韓国語",
      en: "英語",
    },
    windowMode: {
      name: "League の画面モード",
      ok: "League の画面モードはオーバーレイに対応しています",
      title: "League がフルスクリーンです",
      why: "オーバーレイは「ボーダーレス」か「ウィンドウ」モードの上にしか表示できません。",
      steps: [
        "League クライアントの歯車アイコンから「ゲーム」を開きます。（ゲーム中は Esc キーから「ビデオ」）",
        "「ウィンドウモード」を「ボーダーレス」にします。",
      ],
      unknown: "画面モードを読み取るため、一度 League を起動してください。",
    },
    clientLanguage: {
      name: "League の言語",
      ok: "League の言語はオーバーレイに対応しています",
      title: "League の言語（{language}）にはまだ対応していません",
      why: "オーグメント名の照合は、英語・繁体字中国語・簡体字中国語・日本語・韓国語にのみ対応しています。",
      steps: [
        "League クライアントの設定（歯車アイコン）から「一般」を開きます。",
        "「言語」を英語、または上記のいずれかにします。League が再起動します。",
      ],
    },
    ocr: {
      name: "文字認識",
      ok: "ゲームの言語の文字認識が使えます",
      title: "Windows に{language}の文字認識パックが必要です",
      titleAny: "Windows に文字認識の言語パックが必要です",
      why: "オーバーレイは画面からオーグメントのカードを読み取り、Windows はインストール済みの言語の文字しか認識できません。",
      steps: [
        "下の「言語設定を開く」をクリックします。",
        "{language}を追加します（一覧にあれば開きます）。インストールの完了を待ちます（インターネット接続が必要）。",
        "文字認識 (OCR) の項目が表示されたら、オンのままにします。",
      ],
      open: "言語設定を開く",
    },
    screenRecording: {
      name: "画面収録",
      ok: "画面収録はオンです",
      title: "画面収録がオフです",
      why: "これがないと、オーグメントのカードを読み取れません。",
      steps: [
        "「システム設定」から「プライバシーとセキュリティ」、「画面収録」を開きます。",
        "wasfun.lol をオンにして、アプリを開き直します。",
      ],
    },
  },
  ko: {
    title: "wasfun.lol 설정하기",
    allSet: "준비가 끝났습니다. 게임을 시작하면 증강 선택 화면에 등급이 표시됩니다.",
    fixThese: "아래에 표시된 항목을 해결해 주세요. 이 목록은 자동으로 갱신됩니다.",
    checking: "확인 중…",
    close: "닫기",
    anyLanguage: "리그 오브 레전드의 표시 언어",
    languages: {
      "zh-TW": "중국어(번체, 대만)",
      "zh-CN": "중국어(간체, 중국)",
      ja: "일본어",
      ko: "한국어",
      en: "영어",
    },
    windowMode: {
      name: "리그 오브 레전드 화면 모드",
      ok: "리그 오브 레전드의 화면 모드는 오버레이와 호환됩니다",
      title: "리그 오브 레전드가 전체 화면입니다",
      why: "오버레이는 '테두리 없음' 또는 '창 모드'에서만 위에 표시할 수 있습니다.",
      steps: [
        "리그 오브 레전드 클라이언트의 톱니바퀴 아이콘에서 '게임'을 엽니다. (게임 중에는 Esc 키 → '비디오')",
        "'창 모드'를 '테두리 없음'으로 바꿉니다.",
      ],
      unknown: "화면 모드를 읽을 수 있도록 리그 오브 레전드를 한 번 실행해 주세요.",
    },
    clientLanguage: {
      name: "리그 오브 레전드 언어",
      ok: "리그 오브 레전드의 언어를 사용할 수 있습니다",
      title: "리그 오브 레전드의 언어({language})는 아직 지원하지 않습니다",
      why: "증강 이름은 영어, 중국어(번체·간체), 일본어, 한국어만 비교할 수 있습니다.",
      steps: [
        "리그 오브 레전드 클라이언트의 설정(톱니바퀴 아이콘)에서 '일반'을 엽니다.",
        "'언어'를 영어 또는 위의 다른 언어로 바꿉니다. 클라이언트가 다시 시작됩니다.",
      ],
    },
    ocr: {
      name: "문자 인식",
      ok: "게임 언어의 문자 인식을 사용할 수 있습니다",
      title: "Windows에 {language} 문자 인식 팩이 필요합니다",
      titleAny: "Windows에 문자 인식 언어 팩이 필요합니다",
      why: "오버레이는 화면에서 증강 카드를 읽고, Windows는 설치된 언어의 글자만 인식할 수 있습니다.",
      steps: [
        "아래의 '언어 설정 열기'를 누릅니다.",
        "{language}를 추가합니다(목록에 있으면 엽니다). 설치가 끝날 때까지 기다립니다(인터넷 필요).",
        "문자 인식(OCR) 항목이 보이면 선택된 상태로 둡니다.",
      ],
      open: "언어 설정 열기",
    },
    screenRecording: {
      name: "화면 기록",
      ok: "화면 기록이 켜져 있습니다",
      title: "화면 기록이 꺼져 있습니다",
      why: "이 권한이 없으면 증강 카드를 읽을 수 없습니다.",
      steps: [
        "'시스템 설정'에서 '개인정보 보호 및 보안', '화면 기록'을 엽니다.",
        "wasfun.lol을 켠 다음 앱을 다시 엽니다.",
      ],
    },
  },
};

const isGuideLanguage = (code: string): code is GuideLanguage =>
  (GUIDE_LANGUAGES as readonly string[]).includes(code);

/**
 * The guide's language: the client's own language when it is one of ours,
 * else the one the PC is set to (a browser-style tag such as zh-Hant-TW),
 * else English.
 */
export function pickLanguage(clientLanguage: string | null, systemTag: string): GuideLanguage {
  if (clientLanguage && isGuideLanguage(clientLanguage)) return clientLanguage;
  const tag = systemTag.toLowerCase();
  if (tag.startsWith("zh")) {
    return tag.includes("hant") || tag.endsWith("-tw") || tag.endsWith("-hk") || tag.endsWith("-mo")
      ? "zh-TW"
      : "zh-CN";
  }
  if (tag.startsWith("ja")) return "ja";
  if (tag.startsWith("ko")) return "ko";
  return "en";
}

/** Fills `{language}` with the language's name as Windows lists it. */
export function withLanguage(text: string, name: string): string {
  return text.split("{language}").join(name);
}
