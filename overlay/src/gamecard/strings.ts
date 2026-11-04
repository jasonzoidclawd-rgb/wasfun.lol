// The "Share this game" card's words, in the guide's 13 languages. zh-TW is
// read by the owner; the others are machine-written and wait for a native read.

import type { GuideLanguage } from "../setup/strings";

export interface GameCardStrings {
  title: string;
  victory: string;
  defeat: string;
  /** The card's heading over the augment list. */
  augments: string;
  /** Names the figure beside an augment: the champion's win rate with it. */
  winRate: string;
  /** Before the source name; the name itself is `SOURCE_NAME`. */
  source: string;
  /** Shown when no finished game has been read yet. */
  empty: string;
  save: string;
  copy: string;
  /** `{path}` stands for the saved file. */
  saved: string;
  copied: string;
  failed: string;
}

/** The data's name, the same in every language. */
export const SOURCE_NAME = "ARAMKit data via wasfun.lol";
export const BRAND = "wasfun.lol";

export const GAME_CARD_STRINGS: Record<GuideLanguage, GameCardStrings> = {
  en: {
    title: "Share this game",
    victory: "Victory",
    defeat: "Defeat",
    augments: "Augments picked",
    winRate: "win rate",
    source: "Source",
    empty: "No finished Mayhem game yet. Play one and open this again a minute after it ends.",
    save: "Save PNG",
    copy: "Copy image",
    saved: "Saved to {path}",
    copied: "Copied to the clipboard",
    failed: "That did not work. Try again.",
  },
  "zh-TW": {
    title: "分享這場對戰",
    victory: "勝利",
    defeat: "敗北",
    augments: "選擇的增幅裝置",
    winRate: "勝率",
    source: "資料來源",
    empty: "還沒有完成的大混戰對戰。打完一場，結束後約一分鐘再開啟此頁。",
    save: "儲存 PNG",
    copy: "複製圖片",
    saved: "已儲存至 {path}",
    copied: "已複製到剪貼簿",
    failed: "操作失敗，請再試一次。",
  },
  "zh-CN": {
    title: "分享这场对局",
    victory: "胜利",
    defeat: "失败",
    augments: "选择的强化符文",
    winRate: "胜率",
    source: "数据来源",
    empty: "还没有完成的海克斯大乱斗对局。打完一场，结束约一分钟后再打开此页。",
    save: "保存 PNG",
    copy: "复制图片",
    saved: "已保存到 {path}",
    copied: "已复制到剪贴板",
    failed: "操作失败，请重试。",
  },
  ja: {
    title: "この試合をシェア",
    victory: "勝利",
    defeat: "敗北",
    augments: "選んだオーグメント",
    winRate: "勝率",
    source: "データ提供",
    empty: "終了したメイヘムの試合がまだありません。1試合遊んで、終了の1分後にもう一度開いてください。",
    save: "PNGを保存",
    copy: "画像をコピー",
    saved: "{path} に保存しました",
    copied: "クリップボードにコピーしました",
    failed: "うまくいきませんでした。もう一度お試しください。",
  },
  ko: {
    title: "이 게임 공유하기",
    victory: "승리",
    defeat: "패배",
    augments: "선택한 증강",
    winRate: "승률",
    source: "데이터 출처",
    empty: "아직 끝난 메이헴 게임이 없습니다. 한 판을 마치고 1분 뒤에 다시 열어 주세요.",
    save: "PNG 저장",
    copy: "이미지 복사",
    saved: "{path}에 저장했습니다",
    copied: "클립보드에 복사했습니다",
    failed: "실패했습니다. 다시 시도해 주세요.",
  },
  es: {
    title: "Comparte esta partida",
    victory: "Victoria",
    defeat: "Derrota",
    augments: "Aumentos elegidos",
    winRate: "tasa de victoria",
    source: "Fuente",
    empty: "Aún no hay ninguna partida de Mayhem terminada. Juega una y vuelve a abrir esto un minuto después de que acabe.",
    save: "Guardar PNG",
    copy: "Copiar imagen",
    saved: "Guardado en {path}",
    copied: "Copiado al portapapeles",
    failed: "No funcionó. Inténtalo de nuevo.",
  },
  "pt-BR": {
    title: "Compartilhe esta partida",
    victory: "Vitória",
    defeat: "Derrota",
    augments: "Aprimoramentos escolhidos",
    winRate: "taxa de vitória",
    source: "Fonte",
    empty: "Ainda não há nenhuma partida de Mayhem terminada. Jogue uma e abra isto de novo um minuto depois que ela acabar.",
    save: "Salvar PNG",
    copy: "Copiar imagem",
    saved: "Salvo em {path}",
    copied: "Copiado para a área de transferência",
    failed: "Não funcionou. Tente de novo.",
  },
  de: {
    title: "Dieses Spiel teilen",
    victory: "Sieg",
    defeat: "Niederlage",
    augments: "Gewählte Augments",
    winRate: "Siegrate",
    source: "Quelle",
    empty: "Noch kein beendetes Mayhem-Spiel. Spiele eines und öffne dies eine Minute nach dem Ende erneut.",
    save: "PNG speichern",
    copy: "Bild kopieren",
    saved: "Gespeichert unter {path}",
    copied: "In die Zwischenablage kopiert",
    failed: "Das hat nicht geklappt. Versuche es erneut.",
  },
  fr: {
    title: "Partager cette partie",
    victory: "Victoire",
    defeat: "Défaite",
    augments: "Augments choisis",
    winRate: "taux de victoire",
    source: "Source",
    empty: "Aucune partie Mayhem terminée pour l'instant. Jouez-en une et rouvrez ceci une minute après sa fin.",
    save: "Enregistrer en PNG",
    copy: "Copier l'image",
    saved: "Enregistré dans {path}",
    copied: "Copié dans le presse-papiers",
    failed: "Ça n'a pas marché. Réessayez.",
  },
  ru: {
    title: "Поделиться этой игрой",
    victory: "Победа",
    defeat: "Поражение",
    augments: "Выбранные аугментации",
    winRate: "процент побед",
    source: "Источник",
    empty: "Пока нет завершённой игры в Mayhem. Сыграйте и откройте это снова через минуту после конца матча.",
    save: "Сохранить PNG",
    copy: "Копировать изображение",
    saved: "Сохранено: {path}",
    copied: "Скопировано в буфер обмена",
    failed: "Не получилось. Попробуйте ещё раз.",
  },
  vi: {
    title: "Chia sẻ ván này",
    victory: "Thắng",
    defeat: "Thua",
    augments: "Nâng cấp đã chọn",
    winRate: "tỷ lệ thắng",
    source: "Nguồn",
    empty: "Chưa có ván Mayhem nào đã kết thúc. Hãy chơi một ván rồi mở lại trang này sau khi kết thúc khoảng một phút.",
    save: "Lưu PNG",
    copy: "Sao chép ảnh",
    saved: "Đã lưu tại {path}",
    copied: "Đã sao chép vào bộ nhớ tạm",
    failed: "Không thành công. Hãy thử lại.",
  },
  tr: {
    title: "Bu oyunu paylaş",
    victory: "Zafer",
    defeat: "Yenilgi",
    augments: "Seçilen güçlendirmeler",
    winRate: "kazanma oranı",
    source: "Kaynak",
    empty: "Henüz biten bir Mayhem oyunu yok. Bir oyun oyna ve bittikten bir dakika sonra burayı tekrar aç.",
    save: "PNG kaydet",
    copy: "Görseli kopyala",
    saved: "Şuraya kaydedildi: {path}",
    copied: "Panoya kopyalandı",
    failed: "Olmadı. Tekrar dene.",
  },
  pl: {
    title: "Udostępnij tę grę",
    victory: "Zwycięstwo",
    defeat: "Porażka",
    augments: "Wybrane augmenty",
    winRate: "współczynnik wygranych",
    source: "Źródło",
    empty: "Nie ma jeszcze zakończonej gry Mayhem. Zagraj jedną i otwórz to ponownie minutę po jej końcu.",
    save: "Zapisz PNG",
    copy: "Kopiuj obraz",
    saved: "Zapisano w {path}",
    copied: "Skopiowano do schowka",
    failed: "Nie udało się. Spróbuj ponownie.",
  },
};
