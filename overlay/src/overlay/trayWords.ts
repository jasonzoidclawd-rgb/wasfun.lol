// The tray menu's words and its update line (updateStatus.ts), in the
// overlay's 13 languages. The overlay sends the menu words to tray.rs
// (`set_tray_labels`) in the League client's language (uiLocale.tsx). English
// is the original and tray.rs's own default before the first send; every other
// language is machine-written and waits for a native read.

import type { GuideLanguage } from "../setup/strings";

/**
 * The menu lines tray.rs shows, as it receives them. `{key}` stands for the
 * hide key's name and `{next}` for the key a click picks; tray.rs fills them.
 * Field names match tray.rs `TrayLabels` (serde camelCase).
 */
export interface TrayLabels {
  setup: string;
  screenRecording: string;
  showOverlay: string;
  hideOverlay: string;
  hideKey: string;
  diagnostics: string;
  itemSets: string;
  teammates: string;
  buildCardAuto: string;
  buildCardAlways: string;
  buildCardHidden: string;
  sharing: string;
  shareCard: string;
  checkUpdates: string;
  feedback: string;
  exit: string;
}

/** The update line under "Check for updates" (updateStatus.ts updateLine). */
export interface UpdateWords {
  version: (version: string) => string;
  thisVersion: string;
  /** `release` is null when the latest release is not known. */
  testBuild: (running: string, release: string | null) => string;
  store: string;
  checking: string;
  current: (time: string) => string;
  waiting: (version: string) => string;
  downloading: (version: string) => string;
  installing: (version: string) => string;
  failed: (time: string, reason: string) => string;
  /** updateStatus.ts failureReason's known reasons; anything else stays as the updater wrote it. */
  reasons: { platform: string; signature: string; server: string; connection: string; unknown: string };
}

export interface TrayWords {
  menu: TrayLabels;
  update: UpdateWords;
}

export const TRAY_WORDS: Record<GuideLanguage, TrayWords> = {
  en: {
    menu: {
      setup: "Setup guide…",
      screenRecording: "Screen Recording settings…",
      showOverlay: "Show overlay ({key})",
      hideOverlay: "Hide overlay ({key})",
      hideKey: "Hide key: {key} (click: {next})",
      diagnostics: "Show or hide diagnostics",
      itemSets: "Add builds to the in-game shop",
      teammates: "Show teammates' recent games",
      buildCardAuto: "Build card in game: at the shop (click: keep on screen)",
      buildCardAlways: "Build card in game: kept on screen (click: hide)",
      buildCardHidden: "Build card in game: hidden (click: at the shop)",
      sharing: "Game sharing…",
      shareCard: "Share last game…",
      checkUpdates: "Check for updates",
      feedback: "Report a problem or idea…",
      exit: "Exit",
    },
    update: {
      version: (v) => `Version ${v}`,
      thisVersion: "This version",
      testBuild: (running, release) =>
        `${running} (test build) · Check for updates installs ${release ? `release ${release}` : "the latest release"}`,
      store: "updates come from the Microsoft Store",
      checking: "checking for updates…",
      current: (time) => `up to date (checked ${time})`,
      waiting: (v) => `${v} installs when this game ends`,
      downloading: (v) => `downloading ${v}…`,
      installing: (v) => `Installing ${v}…`,
      failed: (time, reason) => `update check failed at ${time} (${reason})`,
      reasons: {
        platform: "no update for this computer yet",
        signature: "the download's signature did not match",
        server: "the update server did not answer",
        connection: "no connection",
        unknown: "unknown error",
      },
    },
  },
  "zh-TW": {
    menu: {
      setup: "設定指南…",
      screenRecording: "螢幕錄製設定…",
      showOverlay: "顯示 overlay（{key}）",
      hideOverlay: "隱藏 overlay（{key}）",
      hideKey: "隱藏鍵：{key}（點一下：{next}）",
      diagnostics: "顯示或隱藏診斷資訊",
      itemSets: "把出裝加入遊戲內商店",
      teammates: "顯示隊友最近的對戰",
      buildCardAuto: "遊戲內出裝卡：開商店時顯示（點一下：一直顯示）",
      buildCardAlways: "遊戲內出裝卡：一直顯示（點一下：隱藏）",
      buildCardHidden: "遊戲內出裝卡：隱藏（點一下：開商店時顯示）",
      sharing: "對戰分享…",
      shareCard: "分享上一場…",
      checkUpdates: "檢查更新",
      feedback: "回報問題或建議…",
      exit: "結束",
    },
    update: {
      version: (v) => `版本 ${v}`,
      thisVersion: "這個版本",
      testBuild: (running, release) =>
        `${running}（測試版）· 檢查更新會安裝${release ? `正式版 ${release}` : "最新正式版"}`,
      store: "由 Microsoft Store 更新",
      checking: "正在檢查更新…",
      current: (time) => `已是最新（${time} 檢查）`,
      waiting: (v) => `${v} 會在這場結束後安裝`,
      downloading: (v) => `正在下載 ${v}…`,
      installing: (v) => `正在安裝 ${v}…`,
      failed: (time, reason) => `${time} 檢查更新失敗（${reason}）`,
      reasons: {
        platform: "這台電腦還沒有更新",
        signature: "下載檔的簽章不符",
        server: "更新伺服器沒有回應",
        connection: "沒有網路連線",
        unknown: "未知錯誤",
      },
    },
  },
  "zh-CN": {
    menu: {
      setup: "设置指南…",
      screenRecording: "屏幕录制设置…",
      showOverlay: "显示 overlay（{key}）",
      hideOverlay: "隐藏 overlay（{key}）",
      hideKey: "隐藏键：{key}（点击：{next}）",
      diagnostics: "显示或隐藏诊断信息",
      itemSets: "把出装加入游戏内商店",
      teammates: "显示队友最近的对局",
      buildCardAuto: "游戏内出装卡：打开商店时显示（点击：一直显示）",
      buildCardAlways: "游戏内出装卡：一直显示（点击：隐藏）",
      buildCardHidden: "游戏内出装卡：隐藏（点击：打开商店时显示）",
      sharing: "对局分享…",
      shareCard: "分享上一局…",
      checkUpdates: "检查更新",
      feedback: "反馈问题或建议…",
      exit: "退出",
    },
    update: {
      version: (v) => `版本 ${v}`,
      thisVersion: "此版本",
      testBuild: (running, release) =>
        `${running}（测试版）· 检查更新会安装${release ? `正式版 ${release}` : "最新正式版"}`,
      store: "由 Microsoft Store 更新",
      checking: "正在检查更新…",
      current: (time) => `已是最新（${time} 检查）`,
      waiting: (v) => `${v} 将在本局结束后安装`,
      downloading: (v) => `正在下载 ${v}…`,
      installing: (v) => `正在安装 ${v}…`,
      failed: (time, reason) => `${time} 检查更新失败（${reason}）`,
      reasons: {
        platform: "这台电脑暂无更新",
        signature: "下载文件的签名不符",
        server: "更新服务器没有响应",
        connection: "没有网络连接",
        unknown: "未知错误",
      },
    },
  },
  ja: {
    menu: {
      setup: "セットアップガイド…",
      screenRecording: "画面収録の設定…",
      showOverlay: "オーバーレイを表示（{key}）",
      hideOverlay: "オーバーレイを非表示（{key}）",
      hideKey: "非表示キー：{key}（クリック：{next}）",
      diagnostics: "診断情報の表示・非表示",
      itemSets: "ゲーム内ショップにビルドを追加",
      teammates: "味方の最近の試合を表示",
      buildCardAuto: "ゲーム内ビルドカード：ショップを開いたとき（クリック：常に表示）",
      buildCardAlways: "ゲーム内ビルドカード：常に表示（クリック：非表示）",
      buildCardHidden: "ゲーム内ビルドカード：非表示（クリック：ショップを開いたとき）",
      sharing: "試合の共有…",
      shareCard: "前回の試合を共有…",
      checkUpdates: "アップデートを確認",
      feedback: "問題やアイデアを報告…",
      exit: "終了",
    },
    update: {
      version: (v) => `バージョン ${v}`,
      thisVersion: "このバージョン",
      testBuild: (running, release) =>
        `${running}（テストビルド）· アップデート確認で${release ? `リリース ${release}` : "最新リリース"}をインストール`,
      store: "Microsoft Store から更新されます",
      checking: "アップデートを確認中…",
      current: (time) => `最新です（${time} に確認）`,
      waiting: (v) => `${v} はこの試合の終了後にインストールされます`,
      downloading: (v) => `${v} をダウンロード中…`,
      installing: (v) => `${v} をインストール中…`,
      failed: (time, reason) => `${time} にアップデート確認に失敗（${reason}）`,
      reasons: {
        platform: "このコンピューター向けのアップデートはまだありません",
        signature: "ダウンロードの署名が一致しません",
        server: "アップデートサーバーが応答しません",
        connection: "接続できません",
        unknown: "不明なエラー",
      },
    },
  },
  ko: {
    menu: {
      setup: "설정 가이드…",
      screenRecording: "화면 기록 설정…",
      showOverlay: "오버레이 표시({key})",
      hideOverlay: "오버레이 숨기기({key})",
      hideKey: "숨기기 키: {key}(클릭: {next})",
      diagnostics: "진단 정보 표시/숨기기",
      itemSets: "게임 내 상점에 빌드 추가",
      teammates: "팀원의 최근 게임 표시",
      buildCardAuto: "게임 내 빌드 카드: 상점을 열 때(클릭: 항상 표시)",
      buildCardAlways: "게임 내 빌드 카드: 항상 표시(클릭: 숨기기)",
      buildCardHidden: "게임 내 빌드 카드: 숨김(클릭: 상점을 열 때)",
      sharing: "게임 공유…",
      shareCard: "지난 게임 공유…",
      checkUpdates: "업데이트 확인",
      feedback: "문제나 아이디어 보내기…",
      exit: "종료",
    },
    update: {
      version: (v) => `버전 ${v}`,
      thisVersion: "이 버전",
      testBuild: (running, release) =>
        `${running}(테스트 빌드) · 업데이트 확인 시 ${release ? `릴리스 ${release}` : "최신 릴리스"}를 설치합니다`,
      store: "Microsoft Store에서 업데이트됩니다",
      checking: "업데이트 확인 중…",
      current: (time) => `최신 버전입니다(${time}에 확인)`,
      waiting: (v) => `${v}은(는) 이 게임이 끝나면 설치됩니다`,
      downloading: (v) => `${v} 다운로드 중…`,
      installing: (v) => `${v} 설치 중…`,
      failed: (time, reason) => `${time}에 업데이트 확인 실패(${reason})`,
      reasons: {
        platform: "이 컴퓨터용 업데이트가 아직 없습니다",
        signature: "다운로드 서명이 일치하지 않습니다",
        server: "업데이트 서버가 응답하지 않습니다",
        connection: "연결 없음",
        unknown: "알 수 없는 오류",
      },
    },
  },
  es: {
    menu: {
      setup: "Guía de configuración…",
      screenRecording: "Ajustes de grabación de pantalla…",
      showOverlay: "Mostrar overlay ({key})",
      hideOverlay: "Ocultar overlay ({key})",
      hideKey: "Tecla de ocultar: {key} (clic: {next})",
      diagnostics: "Mostrar u ocultar diagnóstico",
      itemSets: "Añadir builds a la tienda del juego",
      teammates: "Mostrar partidas recientes de los aliados",
      buildCardAuto: "Tarjeta de build en partida: en la tienda (clic: dejar en pantalla)",
      buildCardAlways: "Tarjeta de build en partida: siempre en pantalla (clic: ocultar)",
      buildCardHidden: "Tarjeta de build en partida: oculta (clic: en la tienda)",
      sharing: "Compartir partidas…",
      shareCard: "Compartir la última partida…",
      checkUpdates: "Buscar actualizaciones",
      feedback: "Informar de un problema o una idea…",
      exit: "Salir",
    },
    update: {
      version: (v) => `Versión ${v}`,
      thisVersion: "Esta versión",
      testBuild: (running, release) =>
        `${running} (versión de prueba) · Buscar actualizaciones instala ${release ? `la versión ${release}` : "la última versión"}`,
      store: "las actualizaciones llegan desde Microsoft Store",
      checking: "buscando actualizaciones…",
      current: (time) => `al día (comprobado a las ${time})`,
      waiting: (v) => `${v} se instala cuando termine esta partida`,
      downloading: (v) => `descargando ${v}…`,
      installing: (v) => `Instalando ${v}…`,
      failed: (time, reason) => `falló la búsqueda de actualizaciones a las ${time} (${reason})`,
      reasons: {
        platform: "aún no hay actualización para este equipo",
        signature: "la firma de la descarga no coincide",
        server: "el servidor de actualizaciones no respondió",
        connection: "sin conexión",
        unknown: "error desconocido",
      },
    },
  },
  "pt-BR": {
    menu: {
      setup: "Guia de configuração…",
      screenRecording: "Ajustes de gravação de tela…",
      showOverlay: "Mostrar overlay ({key})",
      hideOverlay: "Ocultar overlay ({key})",
      hideKey: "Tecla de ocultar: {key} (clique: {next})",
      diagnostics: "Mostrar ou ocultar diagnóstico",
      itemSets: "Adicionar builds à loja do jogo",
      teammates: "Mostrar partidas recentes dos aliados",
      buildCardAuto: "Card de build na partida: na loja (clique: manter na tela)",
      buildCardAlways: "Card de build na partida: sempre na tela (clique: ocultar)",
      buildCardHidden: "Card de build na partida: oculto (clique: na loja)",
      sharing: "Compartilhar partidas…",
      shareCard: "Compartilhar a última partida…",
      checkUpdates: "Verificar atualizações",
      feedback: "Relatar um problema ou ideia…",
      exit: "Sair",
    },
    update: {
      version: (v) => `Versão ${v}`,
      thisVersion: "Esta versão",
      testBuild: (running, release) =>
        `${running} (versão de teste) · Verificar atualizações instala ${release ? `a versão ${release}` : "a versão mais recente"}`,
      store: "as atualizações vêm da Microsoft Store",
      checking: "verificando atualizações…",
      current: (time) => `atualizado (verificado às ${time})`,
      waiting: (v) => `${v} será instalada quando esta partida acabar`,
      downloading: (v) => `baixando ${v}…`,
      installing: (v) => `Instalando ${v}…`,
      failed: (time, reason) => `a verificação de atualizações falhou às ${time} (${reason})`,
      reasons: {
        platform: "ainda não há atualização para este computador",
        signature: "a assinatura do download não confere",
        server: "o servidor de atualizações não respondeu",
        connection: "sem conexão",
        unknown: "erro desconhecido",
      },
    },
  },
  de: {
    menu: {
      setup: "Einrichtungshilfe…",
      screenRecording: "Einstellungen für Bildschirmaufnahme…",
      showOverlay: "Overlay einblenden ({key})",
      hideOverlay: "Overlay ausblenden ({key})",
      hideKey: "Ausblendetaste: {key} (Klick: {next})",
      diagnostics: "Diagnose ein- oder ausblenden",
      itemSets: "Builds zum Shop im Spiel hinzufügen",
      teammates: "Letzte Spiele der Mitspieler zeigen",
      buildCardAuto: "Build-Karte im Spiel: am Shop (Klick: auf dem Bildschirm lassen)",
      buildCardAlways: "Build-Karte im Spiel: immer sichtbar (Klick: ausblenden)",
      buildCardHidden: "Build-Karte im Spiel: ausgeblendet (Klick: am Shop)",
      sharing: "Spiele teilen…",
      shareCard: "Letztes Spiel teilen…",
      checkUpdates: "Nach Updates suchen",
      feedback: "Problem oder Idee melden…",
      exit: "Beenden",
    },
    update: {
      version: (v) => `Version ${v}`,
      thisVersion: "Diese Version",
      testBuild: (running, release) =>
        `${running} (Testversion) · Nach Updates suchen installiert ${release ? `Version ${release}` : "die neueste Version"}`,
      store: "Updates kommen aus dem Microsoft Store",
      checking: "suche nach Updates…",
      current: (time) => `aktuell (geprüft um ${time})`,
      waiting: (v) => `${v} wird nach diesem Spiel installiert`,
      downloading: (v) => `lade ${v} herunter…`,
      installing: (v) => `Installiere ${v}…`,
      failed: (time, reason) => `Update-Suche um ${time} fehlgeschlagen (${reason})`,
      reasons: {
        platform: "noch kein Update für diesen Computer",
        signature: "die Signatur des Downloads stimmt nicht",
        server: "der Update-Server hat nicht geantwortet",
        connection: "keine Verbindung",
        unknown: "unbekannter Fehler",
      },
    },
  },
  fr: {
    menu: {
      setup: "Guide d'installation…",
      screenRecording: "Réglages d'enregistrement de l'écran…",
      showOverlay: "Afficher l'overlay ({key})",
      hideOverlay: "Masquer l'overlay ({key})",
      hideKey: "Touche de masquage : {key} (clic : {next})",
      diagnostics: "Afficher ou masquer le diagnostic",
      itemSets: "Ajouter les builds à la boutique en jeu",
      teammates: "Afficher les parties récentes des alliés",
      buildCardAuto: "Carte de build en jeu : à la boutique (clic : garder à l'écran)",
      buildCardAlways: "Carte de build en jeu : toujours à l'écran (clic : masquer)",
      buildCardHidden: "Carte de build en jeu : masquée (clic : à la boutique)",
      sharing: "Partage des parties…",
      shareCard: "Partager la dernière partie…",
      checkUpdates: "Rechercher des mises à jour",
      feedback: "Signaler un problème ou une idée…",
      exit: "Quitter",
    },
    update: {
      version: (v) => `Version ${v}`,
      thisVersion: "Cette version",
      testBuild: (running, release) =>
        `${running} (version de test) · Rechercher des mises à jour installe ${release ? `la version ${release}` : "la dernière version"}`,
      store: "les mises à jour viennent du Microsoft Store",
      checking: "recherche de mises à jour…",
      current: (time) => `à jour (vérifié à ${time})`,
      waiting: (v) => `${v} s'installera à la fin de cette partie`,
      downloading: (v) => `téléchargement de ${v}…`,
      installing: (v) => `Installation de ${v}…`,
      failed: (time, reason) => `échec de la recherche de mises à jour à ${time} (${reason})`,
      reasons: {
        platform: "pas encore de mise à jour pour cet ordinateur",
        signature: "la signature du téléchargement ne correspond pas",
        server: "le serveur de mises à jour n'a pas répondu",
        connection: "pas de connexion",
        unknown: "erreur inconnue",
      },
    },
  },
  ru: {
    menu: {
      setup: "Мастер настройки…",
      screenRecording: "Настройки записи экрана…",
      showOverlay: "Показать оверлей ({key})",
      hideOverlay: "Скрыть оверлей ({key})",
      hideKey: "Клавиша скрытия: {key} (клик: {next})",
      diagnostics: "Показать или скрыть диагностику",
      itemSets: "Добавлять сборки в магазин в игре",
      teammates: "Показывать недавние матчи союзников",
      buildCardAuto: "Карточка сборки в игре: у магазина (клик: держать на экране)",
      buildCardAlways: "Карточка сборки в игре: всегда на экране (клик: скрыть)",
      buildCardHidden: "Карточка сборки в игре: скрыта (клик: у магазина)",
      sharing: "Обмен матчами…",
      shareCard: "Поделиться последним матчем…",
      checkUpdates: "Проверить обновления",
      feedback: "Сообщить о проблеме или идее…",
      exit: "Выход",
    },
    update: {
      version: (v) => `Версия ${v}`,
      thisVersion: "Эта версия",
      testBuild: (running, release) =>
        `${running} (тестовая сборка) · Проверка обновлений установит ${release ? `версию ${release}` : "последнюю версию"}`,
      store: "обновления приходят из Microsoft Store",
      checking: "проверяю обновления…",
      current: (time) => `обновлений нет (проверено в ${time})`,
      waiting: (v) => `${v} установится после этого матча`,
      downloading: (v) => `загружаю ${v}…`,
      installing: (v) => `Устанавливаю ${v}…`,
      failed: (time, reason) => `проверка обновлений в ${time} не удалась (${reason})`,
      reasons: {
        platform: "для этого компьютера обновления пока нет",
        signature: "подпись загрузки не совпала",
        server: "сервер обновлений не ответил",
        connection: "нет соединения",
        unknown: "неизвестная ошибка",
      },
    },
  },
  vi: {
    menu: {
      setup: "Hướng dẫn cài đặt…",
      screenRecording: "Cài đặt ghi màn hình…",
      showOverlay: "Hiện overlay ({key})",
      hideOverlay: "Ẩn overlay ({key})",
      hideKey: "Phím ẩn: {key} (nhấp: {next})",
      diagnostics: "Hiện hoặc ẩn chẩn đoán",
      itemSets: "Thêm lối lên đồ vào cửa hàng trong game",
      teammates: "Hiện các trận gần đây của đồng đội",
      buildCardAuto: "Thẻ lên đồ trong game: khi mở cửa hàng (nhấp: luôn hiện)",
      buildCardAlways: "Thẻ lên đồ trong game: luôn hiện (nhấp: ẩn)",
      buildCardHidden: "Thẻ lên đồ trong game: ẩn (nhấp: khi mở cửa hàng)",
      sharing: "Chia sẻ trận đấu…",
      shareCard: "Chia sẻ trận vừa rồi…",
      checkUpdates: "Kiểm tra cập nhật",
      feedback: "Báo lỗi hoặc góp ý…",
      exit: "Thoát",
    },
    update: {
      version: (v) => `Phiên bản ${v}`,
      thisVersion: "Phiên bản này",
      testBuild: (running, release) =>
        `${running} (bản thử) · Kiểm tra cập nhật sẽ cài ${release ? `bản phát hành ${release}` : "bản phát hành mới nhất"}`,
      store: "cập nhật qua Microsoft Store",
      checking: "đang kiểm tra cập nhật…",
      current: (time) => `đã mới nhất (kiểm tra lúc ${time})`,
      waiting: (v) => `${v} sẽ cài khi trận này kết thúc`,
      downloading: (v) => `đang tải ${v}…`,
      installing: (v) => `Đang cài ${v}…`,
      failed: (time, reason) => `kiểm tra cập nhật thất bại lúc ${time} (${reason})`,
      reasons: {
        platform: "chưa có bản cập nhật cho máy này",
        signature: "chữ ký của bản tải không khớp",
        server: "máy chủ cập nhật không phản hồi",
        connection: "không có kết nối",
        unknown: "lỗi không rõ",
      },
    },
  },
  tr: {
    menu: {
      setup: "Kurulum rehberi…",
      screenRecording: "Ekran kaydı ayarları…",
      showOverlay: "Overlay'i göster ({key})",
      hideOverlay: "Overlay'i gizle ({key})",
      hideKey: "Gizleme tuşu: {key} (tıkla: {next})",
      diagnostics: "Tanılamayı göster veya gizle",
      itemSets: "Dizilimleri oyun içi mağazaya ekle",
      teammates: "Takım arkadaşlarının son maçlarını göster",
      buildCardAuto: "Oyun içi dizilim kartı: mağazada (tıkla: ekranda tut)",
      buildCardAlways: "Oyun içi dizilim kartı: hep ekranda (tıkla: gizle)",
      buildCardHidden: "Oyun içi dizilim kartı: gizli (tıkla: mağazada)",
      sharing: "Maç paylaşımı…",
      shareCard: "Son maçı paylaş…",
      checkUpdates: "Güncellemeleri denetle",
      feedback: "Sorun veya fikir bildir…",
      exit: "Çıkış",
    },
    update: {
      version: (v) => `Sürüm ${v}`,
      thisVersion: "Bu sürüm",
      testBuild: (running, release) =>
        `${running} (test sürümü) · Güncellemeleri denetle ${release ? `${release} sürümünü` : "en son sürümü"} yükler`,
      store: "güncellemeler Microsoft Store'dan gelir",
      checking: "güncellemeler denetleniyor…",
      current: (time) => `güncel (${time} itibarıyla denetlendi)`,
      waiting: (v) => `${v} bu maç bitince yüklenecek`,
      downloading: (v) => `${v} indiriliyor…`,
      installing: (v) => `${v} yükleniyor…`,
      failed: (time, reason) => `${time} güncelleme denetimi başarısız (${reason})`,
      reasons: {
        platform: "bu bilgisayar için henüz güncelleme yok",
        signature: "indirmenin imzası eşleşmedi",
        server: "güncelleme sunucusu yanıt vermedi",
        connection: "bağlantı yok",
        unknown: "bilinmeyen hata",
      },
    },
  },
  pl: {
    menu: {
      setup: "Przewodnik konfiguracji…",
      screenRecording: "Ustawienia nagrywania ekranu…",
      showOverlay: "Pokaż nakładkę ({key})",
      hideOverlay: "Ukryj nakładkę ({key})",
      hideKey: "Klawisz ukrywania: {key} (kliknij: {next})",
      diagnostics: "Pokaż lub ukryj diagnostykę",
      itemSets: "Dodawaj buildy do sklepu w grze",
      teammates: "Pokazuj ostatnie gry sojuszników",
      buildCardAuto: "Karta buildu w grze: przy sklepie (kliknij: zostaw na ekranie)",
      buildCardAlways: "Karta buildu w grze: zawsze na ekranie (kliknij: ukryj)",
      buildCardHidden: "Karta buildu w grze: ukryta (kliknij: przy sklepie)",
      sharing: "Udostępnianie gier…",
      shareCard: "Udostępnij ostatnią grę…",
      checkUpdates: "Sprawdź aktualizacje",
      feedback: "Zgłoś problem lub pomysł…",
      exit: "Zakończ",
    },
    update: {
      version: (v) => `Wersja ${v}`,
      thisVersion: "Ta wersja",
      testBuild: (running, release) =>
        `${running} (wersja testowa) · Sprawdź aktualizacje instaluje ${release ? `wersję ${release}` : "najnowszą wersję"}`,
      store: "aktualizacje przychodzą ze sklepu Microsoft Store",
      checking: "sprawdzam aktualizacje…",
      current: (time) => `aktualna (sprawdzono o ${time})`,
      waiting: (v) => `${v} zainstaluje się po tej grze`,
      downloading: (v) => `pobieram ${v}…`,
      installing: (v) => `Instaluję ${v}…`,
      failed: (time, reason) => `sprawdzanie aktualizacji o ${time} nie powiodło się (${reason})`,
      reasons: {
        platform: "brak jeszcze aktualizacji dla tego komputera",
        signature: "podpis pobranego pliku się nie zgadza",
        server: "serwer aktualizacji nie odpowiedział",
        connection: "brak połączenia",
        unknown: "nieznany błąd",
      },
    },
  },
};
