// The champion select panel's top build by play style words, and the
// shop item set's name for an augment's build, in the site's 13 languages
// (champselect/ChampSelectPanel.tsx, model/itemSet.ts).

import { badgeLocale, type BadgeLocale } from "./presentation";

export interface KeyAugmentLabels {
  /** Heads the champion's top build by play style. */
  styles: string;
  /** Before the augments whose games built a play style. */
  augments: string;
  /** Where the numbers come from. */
  note: string;
  /** Before an augment's name in the title of its shop item set. */
  setPrefix: string;
}

const LABELS: Record<BadgeLocale, KeyAugmentLabels> = {
  en: {
    styles: "Top builds by play style",
    augments: "Augments",
    note: "Most built core per style · augments whose games built it",
    setPrefix: "Augment",
  },
  "zh-TW": {
    styles: "各玩法熱門出裝",
    augments: "增幅",
    note: "每種玩法最多人出的核心・帶入此玩法的增幅",
    setPrefix: "增幅",
  },
  "zh-CN": {
    styles: "各玩法热门出装",
    augments: "强化",
    note: "每种玩法最多人出的核心・带入此玩法的强化",
    setPrefix: "强化",
  },
  ja: {
    styles: "プレイスタイル別の人気ビルド",
    augments: "オーグメント",
    note: "スタイルごとの最多コア・そのビルドになったオーグメント",
    setPrefix: "オーグメント",
  },
  ko: {
    styles: "플레이 스타일별 인기 빌드",
    augments: "증강",
    note: "스타일별 최다 코어 · 그 빌드로 이어진 증강",
    setPrefix: "증강",
  },
  es: {
    styles: "Mejores builds por estilo",
    augments: "Aumentos",
    note: "Núcleo más construido por estilo · aumentos cuyas partidas lo construyeron",
    setPrefix: "Aumento",
  },
  "pt-BR": {
    styles: "Melhores builds por estilo",
    augments: "Aprimoramentos",
    note: "Núcleo mais montado por estilo · aprimoramentos cujas partidas o montaram",
    setPrefix: "Aprimoramento",
  },
  de: {
    styles: "Top-Builds nach Spielstil",
    augments: "Augmentierungen",
    note: "Häufigster Kern je Stil · Augmentierungen, deren Spiele ihn bauten",
    setPrefix: "Augmentierung",
  },
  fr: {
    styles: "Meilleurs builds par style",
    augments: "Augments",
    note: "Cœur le plus construit par style · augments dont les parties l'ont construit",
    setPrefix: "Augment",
  },
  ru: {
    styles: "Лучшие сборки по стилю",
    augments: "Аугментации",
    note: "Самое частое ядро для стиля · аугментации, с которыми его собирали",
    setPrefix: "Аугментация",
  },
  vi: {
    styles: "Trang bị hàng đầu theo lối chơi",
    augments: "Lõi Nâng Cấp",
    note: "Bộ trang bị chính phổ biến nhất mỗi lối chơi · Lõi Nâng Cấp dẫn tới lối chơi đó",
    setPrefix: "Lõi",
  },
  tr: {
    styles: "Tarza göre en iyi yapılar",
    augments: "Eklentiler",
    note: "Her tarzın en çok kurulan çekirdeği · o yapıya götüren eklentiler",
    setPrefix: "Eklenti",
  },
  pl: {
    styles: "Najlepsze buildy według stylu",
    augments: "Ulepszenia",
    note: "Najczęstszy rdzeń każdego stylu · ulepszenia, z którymi go budowano",
    setPrefix: "Ulepszenie",
  },
};

export function localizedKeyAugments(locale: string): KeyAugmentLabels {
  return LABELS[badgeLocale(locale)];
}
