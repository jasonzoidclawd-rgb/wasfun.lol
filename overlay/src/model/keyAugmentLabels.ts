// The champion select panel's play styles and key augments words, and the
// shop item set's name for an augment's build, in the site's 13 languages
// (champselect/ChampSelectPanel.tsx, model/itemSet.ts).

import { badgeLocale, type BadgeLocale } from "./presentation";

export interface KeyAugmentLabels {
  /** Before the champion's build families with their share of its games. */
  styles: string;
  title: string;
  /** Beside an augment listed as one of the champion's most taken. */
  played: string;
  /** Beside an augment listed as one of its best by win rate. */
  best: string;
  /** Before an augment's name in the title of its shop item set. */
  setPrefix: string;
  /** Where the numbers come from. */
  note: string;
}

const LABELS: Record<BadgeLocale, KeyAugmentLabels> = {
  en: {
    styles: "Play styles",
    title: "Key augments",
    played: "Most taken",
    best: "Top WR",
    setPrefix: "Augment",
    note: "Win rate with that one augment · items: games that took it",
  },
  "zh-TW": {
    styles: "常見玩法",
    title: "關鍵增幅裝置",
    played: "最常拿",
    best: "勝率高",
    setPrefix: "增幅",
    note: "單張增幅勝率・出裝取自拿到它的對局",
  },
  "zh-CN": {
    styles: "常见玩法",
    title: "关键强化符文",
    played: "最常拿",
    best: "胜率高",
    setPrefix: "强化",
    note: "单张强化胜率・出装取自拿到它的对局",
  },
  ja: {
    styles: "主なプレイスタイル",
    title: "重要なオーグメント",
    played: "採用率トップ",
    best: "高勝率",
    setPrefix: "オーグメント",
    note: "そのオーグメント単体の勝率・アイテムは取得した試合から",
  },
  ko: {
    styles: "주요 플레이 스타일",
    title: "핵심 증강",
    played: "가장 많이 선택",
    best: "높은 승률",
    setPrefix: "증강",
    note: "해당 증강 단독 승률 · 아이템은 그 증강을 고른 게임 기준",
  },
  es: {
    styles: "Estilos de juego",
    title: "Aumentos clave",
    played: "Más elegido",
    best: "Mejor % victorias",
    setPrefix: "Aumento",
    note: "% de victorias con ese aumento · objetos: partidas que lo eligieron",
  },
  "pt-BR": {
    styles: "Estilos de jogo",
    title: "Aprimoramentos-chave",
    played: "Mais escolhido",
    best: "Maior taxa de vitória",
    setPrefix: "Aprimoramento",
    note: "Taxa de vitória com esse aprimoramento · itens: partidas que o escolheram",
  },
  de: {
    styles: "Spielstile",
    title: "Wichtige Augmentierungen",
    played: "Am häufigsten gewählt",
    best: "Höchste Siegrate",
    setPrefix: "Augmentierung",
    note: "Siegrate mit dieser Augmentierung · Gegenstände: Spiele, die sie wählten",
  },
  fr: {
    styles: "Styles de jeu",
    title: "Augments clés",
    played: "Le plus pris",
    best: "Meilleur taux de victoire",
    setPrefix: "Augment",
    note: "Taux de victoire avec cet augment · objets : parties qui l'ont pris",
  },
  ru: {
    styles: "Стили игры",
    title: "Ключевые аугментации",
    played: "Берут чаще всего",
    best: "Лучший винрейт",
    setPrefix: "Аугментация",
    note: "Винрейт с этой аугментацией · предметы: из игр, где её взяли",
  },
  vi: {
    styles: "Lối chơi",
    title: "Lõi Nâng Cấp chủ chốt",
    played: "Chọn nhiều nhất",
    best: "Tỉ lệ thắng cao",
    setPrefix: "Lõi",
    note: "Tỉ lệ thắng với riêng lõi đó · trang bị: từ các trận đã chọn nó",
  },
  tr: {
    styles: "Oyun tarzları",
    title: "Önemli eklentiler",
    played: "En çok seçilen",
    best: "En yüksek kazanma oranı",
    setPrefix: "Eklenti",
    note: "Yalnız o eklentiyle kazanma oranı · eşyalar: onu seçen maçlar",
  },
  pl: {
    styles: "Style gry",
    title: "Kluczowe ulepszenia",
    played: "Najczęściej brane",
    best: "Najwyższy % wygranych",
    setPrefix: "Ulepszenie",
    note: "% wygranych z tym jednym ulepszeniem · przedmioty: gry, w których je wzięto",
  },
};

export function localizedKeyAugments(locale: string): KeyAugmentLabels {
  return LABELS[badgeLocale(locale)];
}
