// The champion select panel's top build by play style words, and the
// shop item set's name for an augment's build, in the site's 13 languages
// (champselect/ChampSelectPanel.tsx, model/itemSet.ts).

import { badgeLocale, type BadgeLocale } from "./presentation";

export interface KeyAugmentLabels {
  /** Heads the champion's top build by play style. */
  styles: string;
  /** Before the augments whose games built a play style, with their win rates. */
  augments: string;
  /** Where the numbers come from. */
  note: string;
  /** Before an augment's name in the title of its shop item set. */
  setPrefix: string;
}

const LABELS: Record<BadgeLocale, KeyAugmentLabels> = {
  en: {
    styles: "Top builds by play style",
    augments: "Augments (WR)",
    note: "Most built core per style · augments whose games built it, most taken first · green: best win rate",
    setPrefix: "Augment",
  },
  "zh-TW": {
    styles: "各玩法熱門出裝",
    augments: "增幅（勝率）",
    note: "每種玩法最多人出的核心・帶入此玩法的增幅，依選取率・綠色：勝率最高",
    setPrefix: "增幅",
  },
  "zh-CN": {
    styles: "各玩法热门出装",
    augments: "强化（胜率）",
    note: "每种玩法最多人出的核心・带入此玩法的强化，按选取率・绿色：胜率最高",
    setPrefix: "强化",
  },
  ja: {
    styles: "プレイスタイル別の人気ビルド",
    augments: "オーグメント（勝率）",
    note: "スタイルごとの最多コア・そのビルドになったオーグメント（採用率順）・緑：最高勝率",
    setPrefix: "オーグメント",
  },
  ko: {
    styles: "플레이 스타일별 인기 빌드",
    augments: "증강 (승률)",
    note: "스타일별 최다 코어 · 그 빌드로 이어진 증강, 선택률순 · 초록: 최고 승률",
    setPrefix: "증강",
  },
  es: {
    styles: "Mejores builds por estilo",
    augments: "Aumentos (% vic.)",
    note: "Núcleo más construido por estilo · aumentos cuyas partidas lo construyeron, por elección · verde: mejor % de victorias",
    setPrefix: "Aumento",
  },
  "pt-BR": {
    styles: "Melhores builds por estilo",
    augments: "Aprimoramentos (% vit.)",
    note: "Núcleo mais montado por estilo · aprimoramentos cujas partidas o montaram, por escolha · verde: maior taxa de vitória",
    setPrefix: "Aprimoramento",
  },
  de: {
    styles: "Top-Builds nach Spielstil",
    augments: "Augmentierungen (Siegrate)",
    note: "Häufigster Kern je Stil · Augmentierungen, deren Spiele ihn bauten, nach Wahlrate · grün: höchste Siegrate",
    setPrefix: "Augmentierung",
  },
  fr: {
    styles: "Meilleurs builds par style",
    augments: "Augments (% vict.)",
    note: "Cœur le plus construit par style · augments dont les parties l'ont construit, par choix · vert : meilleur taux de victoire",
    setPrefix: "Augment",
  },
  ru: {
    styles: "Лучшие сборки по стилю",
    augments: "Аугментации (винрейт)",
    note: "Самое частое ядро для стиля · аугментации, с которыми его собирали, по частоте · зелёным: лучший винрейт",
    setPrefix: "Аугментация",
  },
  vi: {
    styles: "Trang bị hàng đầu theo lối chơi",
    augments: "Lõi Nâng Cấp (tỉ lệ thắng)",
    note: "Bộ trang bị chính phổ biến nhất mỗi lối chơi · Lõi Nâng Cấp dẫn tới lối chơi đó, theo tỉ lệ chọn · xanh: tỉ lệ thắng cao nhất",
    setPrefix: "Lõi",
  },
  tr: {
    styles: "Tarza göre en iyi yapılar",
    augments: "Eklentiler (kazanma oranı)",
    note: "Her tarzın en çok kurulan çekirdeği · o yapıya götüren eklentiler, seçilme sırasıyla · yeşil: en yüksek kazanma oranı",
    setPrefix: "Eklenti",
  },
  pl: {
    styles: "Najlepsze buildy według stylu",
    augments: "Ulepszenia (% wygranych)",
    note: "Najczęstszy rdzeń każdego stylu · ulepszenia, z którymi go budowano, wg wyboru · zielone: najwyższy % wygranych",
    setPrefix: "Ulepszenie",
  },
};

export function localizedKeyAugments(locale: string): KeyAugmentLabels {
  return LABELS[badgeLocale(locale)];
}
