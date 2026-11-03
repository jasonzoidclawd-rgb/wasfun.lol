// The setup guide's words, in the languages the client reads cards in. Each
// language sits in one block so a native speaker can check it in one read.
// zh-TW is read by the owner; every other language is machine-written and
// waits for a native read.

import { badgeLocale } from "../model/presentation";

export const GUIDE_LANGUAGES = [
  "en",
  "zh-TW",
  "zh-CN",
  "ja",
  "ko",
  "es",
  "pt-BR",
  "de",
  "fr",
  "ru",
  "vi",
  "tr",
  "pl",
] as const;
export type GuideLanguage = (typeof GUIDE_LANGUAGES)[number];

/** The languages the card reader tells apart: the same 13 codes. */
export type CardLanguage = GuideLanguage;

/** Each language in its own words, for the languages League's cards can be read in. */
export const NATIVE_LANGUAGE_NAMES =
  "English, 繁體中文, 简体中文, 日本語, 한국어, Español, Português, Deutsch, Français, Русский, Tiếng Việt, Türkçe, Polski";

export interface GuideStrings {
  title: string;
  allSet: string;
  fixThese: string;
  checking: string;
  close: string;
  /** Stands for `{language}` when the client's language is not known. */
  anyLanguage: string;
  /**
   * The names Windows' language list shows, where this block spells them out;
   * the rest come from the browser's own language names (`languageLabel`).
   */
  languages?: Partial<Record<CardLanguage, string>>;
  /** Per check: `name` before it is known, `ok` once it passes, `title` and the rest while it fails. */
  windowMode: { name: string; ok: string; title: string; why: string; steps: string[]; unknown: string };
  /** `{language}` stands for the client's own tag, such as it_IT; `{languages}` for `NATIVE_LANGUAGE_NAMES`. */
  clientLanguage: { name: string; ok: string; title: string; why: string; steps: string[] };
  /** `{language}` stands for one of `languages`. */
  ocr: { name: string; ok: string; title: string; titleAny: string; why: string; steps: string[]; open: string };
  screenRecording: { name: string; ok: string; title: string; why: string; steps: string[]; reopen: string };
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
      why: "Augment names are matched in 13 languages: {languages}.",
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
      reopen: "Reopen wasfun.lol",
      steps: [
        "Open System Settings, then Privacy & Security, then Screen Recording.",
        "Switch on wasfun.lol, then reopen the app.",
        "If it is already on, select it, remove it with −, reopen the app and switch it on again.",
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
      why: "增幅裝置名稱目前可比對 13 種語言：{languages}。",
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
      reopen: "重新開啟 wasfun.lol",
      steps: [
        "開啟「系統設定」，進入「隱私權與安全性」，再選「螢幕錄製」。",
        "開啟 wasfun.lol 的開關，然後重新開啟本程式。",
        "如果開關已經是開的：選取它，按「−」移除，重新開啟本程式後再把它打開。",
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
      why: "强化名称目前可匹配 13 种语言：{languages}。",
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
      reopen: "重新打开 wasfun.lol",
      steps: [
        "打开“系统设置”，进入“隐私与安全性”，再选“屏幕录制”。",
        "打开 wasfun.lol 的开关，然后重新打开本程序。",
        "如果开关已经打开：选中它，按“−”移除，重新打开本程序后再把它打开。",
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
      why: "オーグメント名の照合は、次の13言語に対応しています：{languages}。",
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
      reopen: "wasfun.lol を開き直す",
      steps: [
        "「システム設定」から「プライバシーとセキュリティ」、「画面収録」を開きます。",
        "wasfun.lol をオンにして、アプリを開き直します。",
        "すでにオンの場合は、選択して「−」で削除し、アプリを開き直してからもう一度オンにします。",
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
      why: "증강 이름은 다음 13개 언어로 비교할 수 있습니다: {languages}.",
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
      reopen: "wasfun.lol 다시 열기",
      steps: [
        "'시스템 설정'에서 '개인정보 보호 및 보안', '화면 기록'을 엽니다.",
        "wasfun.lol을 켠 다음 앱을 다시 엽니다.",
        "이미 켜져 있다면 선택해 '−'로 삭제하고, 앱을 다시 연 뒤 다시 켭니다.",
      ],
    },
  },
  es: {
    title: "Prepara wasfun.lol",
    allSet: "Todo listo. Empieza una partida y las calificaciones aparecerán en la pantalla de aumentos.",
    fixThese: "Corrige los elementos marcados abajo. Esta lista se actualiza sola.",
    checking: "Comprobando…",
    close: "Cerrar",
    anyLanguage: "el mismo que usa League",
    windowMode: {
      name: "Modo de pantalla de League",
      ok: "El modo de pantalla de League funciona con la superposición",
      title: "League está en pantalla completa",
      why: "La superposición solo puede mostrarse sobre el modo sin bordes o en ventana.",
      steps: [
        "En el cliente de League, pulsa el engranaje y abre Juego. (En una partida: pulsa Esc y abre Vídeo.)",
        "Cambia el Modo de ventana a Sin bordes.",
      ],
      unknown: "Abre League una vez para poder leer su modo de pantalla.",
    },
    clientLanguage: {
      name: "Idioma de League",
      ok: "El idioma de League es uno que la superposición lee",
      title: "El idioma de League ({language}) aún no es compatible",
      why: "Los nombres de los aumentos se reconocen en 13 idiomas: {languages}.",
      steps: [
        "Abre los ajustes del cliente de League (engranaje) y entra en General.",
        "Cambia el Idioma a inglés o a uno de los de arriba. League se reiniciará.",
      ],
    },
    ocr: {
      name: "Reconocimiento de texto",
      ok: "El reconocimiento de texto funciona para el idioma del juego",
      title: "Windows necesita el paquete de reconocimiento de texto de {language}",
      titleAny: "Windows necesita un paquete de idioma de reconocimiento de texto",
      why: "La superposición lee las cartas de aumento de la pantalla, y Windows solo reconoce texto en los idiomas que tiene instalados.",
      steps: [
        "Pulsa «Abrir ajustes de idioma» más abajo.",
        "Añade el idioma: {language} (ábrelo si ya está en la lista) y espera a que termine de instalarse (hace falta internet).",
        "Si aparece una opción de reconocimiento de texto (OCR), déjala marcada.",
      ],
      open: "Abrir ajustes de idioma",
    },
    screenRecording: {
      name: "Grabación de pantalla",
      ok: "La grabación de pantalla está activada",
      title: "La grabación de pantalla está desactivada",
      why: "Sin ella, la superposición no puede leer las cartas de aumento.",
      reopen: "Volver a abrir wasfun.lol",
      steps: [
        "Abre Ajustes del Sistema, luego Privacidad y seguridad y Grabación de pantalla.",
        "Activa wasfun.lol y vuelve a abrir la aplicación.",
        "Si ya está activado, selecciónalo, quítalo con −, vuelve a abrir la aplicación y actívalo de nuevo.",
      ],
    },
  },
  "pt-BR": {
    title: "Prepare o wasfun.lol",
    allSet: "Tudo certo. Comece uma partida e as notas aparecerão na tela de aprimoramentos.",
    fixThese: "Corrija os itens marcados abaixo. Esta lista se atualiza sozinha.",
    checking: "Verificando…",
    close: "Fechar",
    anyLanguage: "o mesmo idioma do League",
    windowMode: {
      name: "Modo de tela do League",
      ok: "O modo de tela do League funciona com a sobreposição",
      title: "O League está em tela cheia",
      why: "A sobreposição só pode aparecer sobre os modos sem bordas ou em janela.",
      steps: [
        "No cliente do League, clique na engrenagem e abra Jogo. (Durante a partida: aperte Esc e abra Vídeo.)",
        "Mude o Modo de janela para Sem bordas.",
      ],
      unknown: "Abra o League uma vez para que o modo de tela possa ser lido.",
    },
    clientLanguage: {
      name: "Idioma do League",
      ok: "O idioma do League é um dos que a sobreposição lê",
      title: "O idioma do League ({language}) ainda não é compatível",
      why: "Os nomes dos aprimoramentos são reconhecidos em 13 idiomas: {languages}.",
      steps: [
        "Abra as configurações do cliente do League (engrenagem) e vá em Geral.",
        "Mude o Idioma para inglês ou outro da lista acima. O League será reiniciado.",
      ],
    },
    ocr: {
      name: "Reconhecimento de texto",
      ok: "O reconhecimento de texto funciona para o idioma do jogo",
      title: "O Windows precisa do pacote de reconhecimento de texto para {language}",
      titleAny: "O Windows precisa de um pacote de idioma de reconhecimento de texto",
      why: "A sobreposição lê as cartas de aprimoramento na tela, e o Windows só reconhece texto nos idiomas instalados.",
      steps: [
        "Clique em “Abrir configurações de idioma” abaixo.",
        "Adicione o idioma: {language} (ou abra-o, se já estiver na lista) e espere a instalação terminar (é preciso ter internet).",
        "Se aparecer uma opção de reconhecimento de texto (OCR), deixe-a marcada.",
      ],
      open: "Abrir configurações de idioma",
    },
    screenRecording: {
      name: "Gravação de tela",
      ok: "A gravação de tela está ativada",
      title: "A gravação de tela está desativada",
      why: "Sem ela, a sobreposição não consegue ler as cartas de aprimoramento.",
      reopen: "Abrir o wasfun.lol de novo",
      steps: [
        "Abra Ajustes do Sistema, depois Privacidade e Segurança e Gravação de Tela.",
        "Ative o wasfun.lol e abra o app de novo.",
        "Se já estiver ativado, selecione-o, remova com −, abra o app de novo e ative outra vez.",
      ],
    },
  },
  de: {
    title: "wasfun.lol einrichten",
    allSet: "Alles bereit. Starte ein Spiel, dann erscheinen die Bewertungen auf dem Augment-Bildschirm.",
    fixThese: "Behebe die unten markierten Punkte. Die Liste aktualisiert sich von selbst.",
    checking: "Prüfe…",
    close: "Schließen",
    anyLanguage: "die Sprache, auf die League eingestellt ist",
    windowMode: {
      name: "Bildschirmmodus von League",
      ok: "Der Bildschirmmodus von League funktioniert mit dem Overlay",
      title: "League läuft im Vollbildmodus",
      why: "Das Overlay kann nur über dem Modus „Rahmenlos“ oder „Fenster“ angezeigt werden.",
      steps: [
        "Klicke im League-Client auf das Zahnrad und öffne „Spiel“. (Im Spiel: Esc drücken und „Video“ öffnen.)",
        "Stelle den Fenstermodus auf „Rahmenlos“.",
      ],
      unknown: "Starte League einmal, damit der Bildschirmmodus gelesen werden kann.",
    },
    clientLanguage: {
      name: "Sprache von League",
      ok: "Die Sprache von League wird vom Overlay gelesen",
      title: "Die Sprache von League ({language}) wird noch nicht unterstützt",
      why: "Augment-Namen werden in 13 Sprachen erkannt: {languages}.",
      steps: [
        "Öffne die Einstellungen des League-Clients (Zahnrad) und dann „Allgemein“.",
        "Stelle die Sprache auf Englisch oder eine der oben genannten ein. League startet neu.",
      ],
    },
    ocr: {
      name: "Texterkennung",
      ok: "Die Texterkennung funktioniert für die Spielsprache",
      title: "Windows braucht das Texterkennungs-Sprachpaket für {language}",
      titleAny: "Windows braucht ein Sprachpaket für die Texterkennung",
      why: "Das Overlay liest die Augment-Karten vom Bildschirm, und Windows erkennt nur Text in installierten Sprachen.",
      steps: [
        "Klicke unten auf „Spracheinstellungen öffnen“.",
        "Füge {language} hinzu (oder öffne es, falls es schon in der Liste steht) und warte, bis die Installation fertig ist (Internet nötig).",
        "Wird eine Option für Texterkennung (OCR) angezeigt, lass sie angehakt.",
      ],
      open: "Spracheinstellungen öffnen",
    },
    screenRecording: {
      name: "Bildschirmaufnahme",
      ok: "Die Bildschirmaufnahme ist aktiviert",
      title: "Die Bildschirmaufnahme ist deaktiviert",
      why: "Ohne sie kann das Overlay die Augment-Karten nicht lesen.",
      reopen: "wasfun.lol neu öffnen",
      steps: [
        "Öffne die Systemeinstellungen, dann „Datenschutz & Sicherheit“ und „Bildschirmaufnahme“.",
        "Aktiviere wasfun.lol und öffne die App erneut.",
        "Ist es schon aktiviert? Wähle es aus, entferne es mit −, öffne die App erneut und aktiviere es wieder.",
      ],
    },
  },
  fr: {
    title: "Préparer wasfun.lol",
    allSet: "Tout est prêt. Lance une partie et les notes s'afficheront sur l'écran des augments.",
    fixThese: "Corrige les éléments marqués ci-dessous. Cette liste se met à jour toute seule.",
    checking: "Vérification…",
    close: "Fermer",
    anyLanguage: "celle que League utilise",
    windowMode: {
      name: "Mode d'affichage de League",
      ok: "Le mode d'affichage de League fonctionne avec l'overlay",
      title: "League est en plein écran",
      why: "L'overlay ne peut s'afficher que par-dessus le mode « Sans bordure » ou « Fenêtré ».",
      steps: [
        "Dans le client League, clique sur la roue dentée et ouvre « Jeu ». (En partie : appuie sur Échap et ouvre « Vidéo ».)",
        "Règle le mode de fenêtre sur « Sans bordure ».",
      ],
      unknown: "Lance League une fois pour que le mode d'affichage puisse être lu.",
    },
    clientLanguage: {
      name: "Langue de League",
      ok: "La langue de League est lue par l'overlay",
      title: "La langue de League ({language}) n'est pas encore prise en charge",
      why: "Les noms d'augments sont reconnus en 13 langues : {languages}.",
      steps: [
        "Ouvre les paramètres du client League (roue dentée), puis « Général ».",
        "Choisis l'anglais ou l'une des langues ci-dessus. League redémarre.",
      ],
    },
    ocr: {
      name: "Reconnaissance de texte",
      ok: "La reconnaissance de texte fonctionne pour la langue du jeu",
      title: "Windows a besoin du pack de reconnaissance de texte ({language})",
      titleAny: "Windows a besoin d'un pack de langue pour la reconnaissance de texte",
      why: "L'overlay lit les cartes d'augment à l'écran, et Windows ne reconnaît le texte que dans les langues installées.",
      steps: [
        "Clique sur « Ouvrir les paramètres de langue » ci-dessous.",
        "Ajoute la langue : {language} (ouvre-la si elle est déjà dans la liste) et attends la fin de l'installation (connexion internet requise).",
        "Si une option de reconnaissance de texte (OCR) est proposée, laisse-la cochée.",
      ],
      open: "Ouvrir les paramètres de langue",
    },
    screenRecording: {
      name: "Enregistrement de l'écran",
      ok: "L'enregistrement de l'écran est activé",
      title: "L'enregistrement de l'écran est désactivé",
      why: "Sans lui, l'overlay ne peut pas lire les cartes d'augment.",
      reopen: "Rouvrir wasfun.lol",
      steps: [
        "Ouvre Réglages Système, puis « Confidentialité et sécurité » et « Enregistrement de l'écran ».",
        "Active wasfun.lol, puis rouvre l'application.",
        "S'il est déjà activé, sélectionne-le, retire-le avec −, rouvre l'application et réactive-le.",
      ],
    },
  },
  ru: {
    title: "Настройка wasfun.lol",
    allSet: "Всё готово. Начните игру, и оценки появятся на экране выбора усилений.",
    fixThese: "Исправьте отмеченные ниже пункты. Список обновляется сам.",
    checking: "Проверка…",
    close: "Закрыть",
    anyLanguage: "тот, что выбран в League",
    windowMode: {
      name: "Режим экрана League",
      ok: "Режим экрана League подходит для оверлея",
      title: "League в полноэкранном режиме",
      why: "Оверлей отображается только поверх режима «Без рамки» или «В окне».",
      steps: [
        "В клиенте League нажмите на шестерёнку и откройте «Игра». (В игре: нажмите Esc и откройте «Видео».)",
        "Установите «Режим окна» на «Без рамки».",
      ],
      unknown: "Запустите League один раз, чтобы можно было считать режим экрана.",
    },
    clientLanguage: {
      name: "Язык League",
      ok: "Язык League поддерживается оверлеем",
      title: "Язык League ({language}) пока не поддерживается",
      why: "Названия усилений распознаются на 13 языках: {languages}.",
      steps: [
        "Откройте настройки клиента League (шестерёнка) и раздел «Общие».",
        "Выберите английский или один из языков выше. League перезапустится.",
      ],
    },
    ocr: {
      name: "Распознавание текста",
      ok: "Распознавание текста работает для языка игры",
      title: "Windows нужен языковой пакет распознавания текста: {language}",
      titleAny: "Windows нужен языковой пакет для распознавания текста",
      why: "Оверлей считывает карточки усилений с экрана, а Windows распознаёт текст только на установленных языках.",
      steps: [
        "Нажмите «Открыть языковые параметры» ниже.",
        "Добавьте язык: {language} (если он уже в списке, откройте его) и дождитесь окончания установки (нужен интернет).",
        "Если для него есть пункт распознавания текста (OCR), оставьте его отмеченным.",
      ],
      open: "Открыть языковые параметры",
    },
    screenRecording: {
      name: "Запись экрана",
      ok: "Запись экрана включена",
      title: "Запись экрана выключена",
      why: "Без неё оверлей не сможет считывать карточки усилений.",
      reopen: "Перезапустить wasfun.lol",
      steps: [
        "Откройте «Системные настройки», затем «Конфиденциальность и безопасность» и «Запись экрана».",
        "Включите wasfun.lol и снова откройте приложение.",
        "Если он уже включён, выберите его, удалите кнопкой «−», снова откройте приложение и включите его ещё раз.",
      ],
    },
  },
  vi: {
    title: "Chuẩn bị wasfun.lol",
    allSet: "Mọi thứ đã sẵn sàng. Hãy vào một trận, điểm đánh giá sẽ hiện trên màn hình chọn Augment.",
    fixThese: "Hãy sửa các mục được đánh dấu bên dưới. Danh sách tự cập nhật.",
    checking: "Đang kiểm tra…",
    close: "Đóng",
    anyLanguage: "ngôn ngữ League đang dùng",
    windowMode: {
      name: "Chế độ màn hình của League",
      ok: "Chế độ màn hình của League dùng được với lớp phủ",
      title: "League đang ở chế độ toàn màn hình",
      why: "Lớp phủ chỉ hiển thị được trên chế độ “Không viền” hoặc “Cửa sổ”.",
      steps: [
        "Trong ứng dụng League, bấm biểu tượng bánh răng và mở “Trò chơi”. (Trong trận: nhấn Esc và mở “Video”.)",
        "Đặt “Chế độ cửa sổ” thành “Không viền”.",
      ],
      unknown: "Hãy mở League một lần để đọc được chế độ màn hình.",
    },
    clientLanguage: {
      name: "Ngôn ngữ của League",
      ok: "Ngôn ngữ của League được lớp phủ hỗ trợ",
      title: "Ngôn ngữ của League ({language}) chưa được hỗ trợ",
      why: "Tên augment được nhận dạng trong 13 ngôn ngữ: {languages}.",
      steps: [
        "Mở cài đặt của ứng dụng League (biểu tượng bánh răng), chọn “Chung”.",
        "Đổi Ngôn ngữ sang tiếng Anh hoặc một ngôn ngữ ở trên. League sẽ khởi động lại.",
      ],
    },
    ocr: {
      name: "Nhận dạng văn bản",
      ok: "Nhận dạng văn bản hoạt động với ngôn ngữ của trò chơi",
      title: "Windows cần gói nhận dạng văn bản cho {language}",
      titleAny: "Windows cần một gói ngôn ngữ nhận dạng văn bản",
      why: "Lớp phủ đọc các thẻ augment từ màn hình, còn Windows chỉ nhận dạng chữ ở những ngôn ngữ đã cài.",
      steps: [
        "Bấm “Mở cài đặt ngôn ngữ” bên dưới.",
        "Thêm {language} (hoặc mở nó nếu đã có trong danh sách) và chờ cài xong (cần internet).",
        "Nếu có tùy chọn nhận dạng văn bản (OCR), hãy giữ nguyên dấu chọn.",
      ],
      open: "Mở cài đặt ngôn ngữ",
    },
    screenRecording: {
      name: "Ghi màn hình",
      ok: "Ghi màn hình đã bật",
      title: "Ghi màn hình đang tắt",
      why: "Không có quyền này, lớp phủ không đọc được các thẻ augment.",
      reopen: "Mở lại wasfun.lol",
      steps: [
        "Mở Cài đặt hệ thống, chọn “Quyền riêng tư & Bảo mật”, rồi “Ghi màn hình”.",
        "Bật wasfun.lol rồi mở lại ứng dụng.",
        "Nếu đã bật sẵn, chọn nó, xóa bằng nút “−”, mở lại ứng dụng rồi bật lại.",
      ],
    },
  },
  tr: {
    title: "wasfun.lol'u hazırla",
    allSet: "Her şey hazır. Bir oyun başlat, notlar güçlendirme ekranında görünecek.",
    fixThese: "Aşağıda işaretli maddeleri düzelt. Bu liste kendiliğinden güncellenir.",
    checking: "Denetleniyor…",
    close: "Kapat",
    anyLanguage: "League'in ayarlı olduğu dil",
    windowMode: {
      name: "League ekran modu",
      ok: "League'in ekran modu bindirmeyle çalışıyor",
      title: "League tam ekranda",
      why: "Bindirme yalnızca “Çerçevesiz” veya “Pencere” modunun üzerinde gösterilebilir.",
      steps: [
        "League istemcisinde dişli simgesine tıklayıp “Oyun” bölümünü aç. (Oyun içinde: Esc'ye bas ve “Video”yu aç.)",
        "Pencere Modu'nu “Çerçevesiz” yap.",
      ],
      unknown: "Ekran modunun okunabilmesi için League'i bir kez başlat.",
    },
    clientLanguage: {
      name: "League dili",
      ok: "League'in dili bindirme tarafından okunuyor",
      title: "League'in dili ({language}) henüz desteklenmiyor",
      why: "Güçlendirme adları 13 dilde tanınır: {languages}.",
      steps: [
        "League istemcisinin ayarlarını (dişli simgesi) aç ve “Genel”e git.",
        "Dili İngilizce veya yukarıdakilerden biri yap. League yeniden başlar.",
      ],
    },
    ocr: {
      name: "Metin tanıma",
      ok: "Metin tanıma oyunun dili için çalışıyor",
      title: "Windows'un {language} metin tanıma dil paketine ihtiyacı var",
      titleAny: "Windows'un bir metin tanıma dil paketine ihtiyacı var",
      why: "Bindirme güçlendirme kartlarını ekrandan okur; Windows ise yalnızca yüklü dillerdeki metni tanır.",
      steps: [
        "Aşağıdaki “Dil ayarlarını aç” düğmesine tıkla.",
        "Şu dili ekle (listede varsa aç): {language}. Kurulumun bitmesini bekle (internet gerekir).",
        "Metin tanıma (OCR) seçeneği listeleniyorsa işaretli bırak.",
      ],
      open: "Dil ayarlarını aç",
    },
    screenRecording: {
      name: "Ekran kaydı",
      ok: "Ekran kaydı açık",
      title: "Ekran kaydı kapalı",
      why: "Bu izin olmadan bindirme güçlendirme kartlarını okuyamaz.",
      reopen: "wasfun.lol'u yeniden başlat",
      steps: [
        "Sistem Ayarları'nı, sonra Gizlilik ve Güvenlik'i ve Ekran Kaydı'nı aç.",
        "wasfun.lol'u aç, sonra uygulamayı yeniden başlat.",
        "Zaten açıksa seçip − ile kaldır, uygulamayı yeniden başlat ve tekrar aç.",
      ],
    },
  },
  pl: {
    title: "Przygotuj wasfun.lol",
    allSet: "Wszystko gotowe. Zacznij grę, a oceny pojawią się na ekranie wzmocnień.",
    fixThese: "Napraw zaznaczone poniżej pozycje. Lista aktualizuje się sama.",
    checking: "Sprawdzanie…",
    close: "Zamknij",
    anyLanguage: "ten, na który ustawiono League",
    windowMode: {
      name: "Tryb ekranu League",
      ok: "Tryb ekranu League działa z nakładką",
      title: "League działa na pełnym ekranie",
      why: "Nakładka może się wyświetlać tylko nad trybem „Bez ramki” lub „W oknie”.",
      steps: [
        "W kliencie League kliknij ikonę zębatki i otwórz „Gra”. (W grze: naciśnij Esc i otwórz „Wideo”.)",
        "Ustaw „Tryb okna” na „Bez ramki”.",
      ],
      unknown: "Uruchom League raz, aby można było odczytać tryb ekranu.",
    },
    clientLanguage: {
      name: "Język League",
      ok: "Język League jest obsługiwany przez nakładkę",
      title: "Język League ({language}) nie jest jeszcze obsługiwany",
      why: "Nazwy wzmocnień są rozpoznawane w 13 językach: {languages}.",
      steps: [
        "Otwórz ustawienia klienta League (zębatka) i wybierz „Ogólne”.",
        "Zmień język na angielski lub jeden z wymienionych wyżej. League uruchomi się ponownie.",
      ],
    },
    ocr: {
      name: "Rozpoznawanie tekstu",
      ok: "Rozpoznawanie tekstu działa dla języka gry",
      title: "Windows potrzebuje pakietu rozpoznawania tekstu dla języka: {language}",
      titleAny: "Windows potrzebuje pakietu językowego do rozpoznawania tekstu",
      why: "Nakładka odczytuje karty wzmocnień z ekranu, a Windows rozpoznaje tekst tylko w zainstalowanych językach.",
      steps: [
        "Kliknij poniżej „Otwórz ustawienia języka”.",
        "Dodaj język: {language} (jeśli jest już na liście, otwórz go) i poczekaj na koniec instalacji (wymaga internetu).",
        "Jeśli widać opcję rozpoznawania tekstu (OCR), zostaw ją zaznaczoną.",
      ],
      open: "Otwórz ustawienia języka",
    },
    screenRecording: {
      name: "Nagrywanie ekranu",
      ok: "Nagrywanie ekranu jest włączone",
      title: "Nagrywanie ekranu jest wyłączone",
      why: "Bez tego uprawnienia nakładka nie odczyta kart wzmocnień.",
      reopen: "Otwórz wasfun.lol ponownie",
      steps: [
        "Otwórz Ustawienia systemowe, potem Prywatność i ochrona oraz Nagrywanie ekranu.",
        "Włącz wasfun.lol i otwórz aplikację ponownie.",
        "Jeśli jest już włączone, zaznacz je, usuń przyciskiem −, otwórz aplikację ponownie i włącz je jeszcze raz.",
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
  return badgeLocale(systemTag);
}

/** Fills `{language}` with the language's name as Windows lists it. */
export function withLanguage(text: string, name: string): string {
  return text.split("{language}").join(name);
}

/** Fills `{languages}` with the languages the card names can be read in. */
export function withLanguages(text: string): string {
  return text.split("{languages}").join(NATIVE_LANGUAGE_NAMES);
}

// The tags the browser's language names are asked for.
const DISPLAY_TAGS: Record<GuideLanguage, string> = {
  en: "en",
  "zh-TW": "zh-Hant-TW",
  "zh-CN": "zh-Hans-CN",
  ja: "ja",
  ko: "ko",
  es: "es",
  "pt-BR": "pt-BR",
  de: "de",
  fr: "fr",
  ru: "ru",
  vi: "vi",
  tr: "tr",
  pl: "pl",
};

/**
 * A card language's name in the guide's language, as Windows' language list
 * spells it: this block's own when it has one, else the browser's. Null for a
 * language the guide does not know.
 */
export function languageLabel(guide: GuideLanguage, code: string | null): string | null {
  if (!code || !isGuideLanguage(code)) return null;
  const own = STRINGS[guide].languages?.[code];
  if (own) return own;
  try {
    const names = new Intl.DisplayNames([DISPLAY_TAGS[guide]], {
      type: "language",
      languageDisplay: "standard",
    });
    return names.of(DISPLAY_TAGS[code]) ?? null;
  } catch {
    return null;
  }
}
