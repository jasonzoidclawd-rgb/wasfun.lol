// The champion select panel's top build by play style words, and the
// shop item set's name for an augment's build, in the site's 13 languages
// (champselect/ChampSelectPanel.tsx, model/itemSet.ts).

import { badgeLocale, type BadgeLocale } from "./presentation";

export interface KeyAugmentLabels {
  /** Heads the champion's top build by play style. */
  styles: string;
  /** Where the numbers come from. */
  note: string;
  /** Before an augment's name in the title of its shop item set. */
  setPrefix: string;
}

const LABELS: Record<BadgeLocale, KeyAugmentLabels> = {
  en: {
    styles: "Top builds by play style",
    note: "Most built core per style, then the augments that lead to it with their win rate · green: best win rate",
    setPrefix: "Augment",
  },
  "zh-TW": {
    styles: "各玩法熱門出裝",
    note: "每種玩法最多人出的核心，下方為帶入此玩法的增幅與勝率・綠色：勝率最高",
    setPrefix: "增幅",
  },
  "zh-CN": {
    styles: "各玩法热门出装",
    note: "每种玩法最多人出的核心，下方为带入此玩法的强化与胜率・绿色：胜率最高",
    setPrefix: "强化",
  },
  ja: {
    styles: "プレイスタイル別の人気ビルド",
    note: "スタイルごとの最多コア、その下にそのビルドになったオーグメントと勝率・緑：最高勝率",
    setPrefix: "オーグメント",
  },
  ko: {
    styles: "플레이 스타일별 인기 빌드",
    note: "스타일별 최다 코어, 아래는 그 빌드로 이어진 증강과 승률 · 초록: 최고 승률",
    setPrefix: "증강",
  },
  es: {
    styles: "Mejores builds por estilo",
    note: "Núcleo más construido por estilo y debajo los aumentos que llevan a él, con su % de victorias · verde: el mejor",
    setPrefix: "Aumento",
  },
  "pt-BR": {
    styles: "Melhores builds por estilo",
    note: "Núcleo mais montado por estilo e abaixo os aprimoramentos que levam a ele, com a taxa de vitória · verde: a maior",
    setPrefix: "Aprimoramento",
  },
  de: {
    styles: "Top-Builds nach Spielstil",
    note: "Häufigster Kern je Stil, darunter die Augmentierungen, die zu ihm führen, mit Siegrate · grün: höchste",
    setPrefix: "Augmentierung",
  },
  fr: {
    styles: "Meilleurs builds par style",
    note: "Cœur le plus construit par style, puis les augments qui y mènent avec leur taux de victoire · vert : le meilleur",
    setPrefix: "Augment",
  },
  ru: {
    styles: "Лучшие сборки по стилю",
    note: "Самое частое ядро для стиля, ниже аугментации, ведущие к нему, с винрейтом · зелёным: лучший",
    setPrefix: "Аугментация",
  },
  vi: {
    styles: "Trang bị hàng đầu theo lối chơi",
    note: "Bộ trang bị chính phổ biến nhất mỗi lối chơi, bên dưới là Lõi Nâng Cấp dẫn tới nó kèm tỉ lệ thắng · xanh: cao nhất",
    setPrefix: "Lõi",
  },
  tr: {
    styles: "Tarza göre en iyi yapılar",
    note: "Her tarzın en çok kurulan çekirdeği, altında ona götüren eklentiler ve kazanma oranları · yeşil: en yüksek",
    setPrefix: "Eklenti",
  },
  pl: {
    styles: "Najlepsze buildy według stylu",
    note: "Najczęstszy rdzeń każdego stylu, pod nim ulepszenia, które do niego prowadzą, z % wygranych · zielone: najwyższy",
    setPrefix: "Ulepszenie",
  },
};

export function localizedKeyAugments(locale: string): KeyAugmentLabels {
  return LABELS[badgeLocale(locale)];
}
