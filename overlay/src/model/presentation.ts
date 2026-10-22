import type { DecisionGrade } from "../contracts/decision";

/** The site's tier scale: ARAMKit tier 1 … 5 (champion-tiers.json) as S+ … C. */
export type TierLetter = "S+" | "S" | "A" | "B" | "C";

const TIER_LETTERS: Record<number, TierLetter> = { 1: "S+", 2: "S", 3: "A", 4: "B", 5: "C" };

/** Class suffix per letter, the same names as the site's grade frames (`.ent.g-*`). */
export const TIER_CLASS: Record<TierLetter, string> = {
  "S+": "g-splus",
  S: "g-s",
  A: "g-a",
  B: "g-b",
  C: "g-c",
};

export interface ChampionTiers {
  provider: string | null;
  patch: string | null;
  dataDate: string | null;
  /** champion slug → augment slug → ARAMKit tier (1 best … 5). */
  champions: Record<string, Record<string, number>>;
}

/**
 * The card's grade for this champion: ARAMKit's own tier for the pair, as on
 * the site's champion pages. Null when ARAMKit has no tier for it (a new
 * augment, or fewer than 400 games): the card then gets no badge.
 */
export function cardTier(
  tiers: ChampionTiers | null,
  championSlug: string | null,
  augmentSlug: string,
): TierLetter | null {
  if (!tiers || !championSlug) return null;
  return tierLetter(tiers.champions[championSlug]?.[augmentSlug]);
}

/** ARAMKit tier 1 … 5 as its letter; null for anything else. */
export function tierLetter(tier: number | null | undefined): TierLetter | null {
  return TIER_LETTERS[tier ?? 0] ?? null;
}

/**
 * The decision model's grade words. The in-game badges show ARAMKit tiers
 * instead; these stay for the member coach and its parity tests.
 */
const GRADE_LABELS: Record<string, Record<DecisionGrade, string>> = {
  en: {
    hot: "Hot",
    strong: "Strong",
    steady: "Steady",
    average: "Average",
    weak: "Warning",
  },
  "zh-TW": {
    hot: "極佳",
    strong: "強勢",
    steady: "穩定",
    average: "普通",
    weak: "警示",
  },
  "zh-CN": {
    hot: "极佳",
    strong: "强势",
    steady: "稳定",
    average: "普通",
    weak: "警示",
  },
  ja: {
    hot: "最適",
    strong: "強力",
    steady: "安定",
    average: "平均",
    weak: "警告",
  },
  ko: {
    hot: "최상",
    strong: "강력",
    steady: "안정",
    average: "보통",
    weak: "경고",
  },
};

function labelLocale(locale: string): keyof typeof GRADE_LABELS {
  if (locale.toLowerCase().startsWith("zh-tw")) return "zh-TW";
  if (locale.toLowerCase().startsWith("zh-cn")) return "zh-CN";
  if (locale.toLowerCase().startsWith("ja")) return "ja";
  if (locale.toLowerCase().startsWith("ko")) return "ko";
  return "en";
}

export function localizedGrade(grade: DecisionGrade, locale: string): string {
  return GRADE_LABELS[labelLocale(locale)][grade];
}

export function confirmPickedAugment(
  pickedAugments: string[],
  offeredAugmentSlugs: string[],
  regionIndex: number,
): string[] {
  const selected = offeredAugmentSlugs[regionIndex];
  if (!selected || pickedAugments.includes(selected)) return pickedAugments;
  return [...pickedAugments, selected];
}

/** The site's 13 languages; the badges and the build strip speak all of them. */
export type BadgeLocale =
  | "en"
  | "zh-TW"
  | "zh-CN"
  | "ja"
  | "ko"
  | "es"
  | "pt-BR"
  | "de"
  | "fr"
  | "ru"
  | "vi"
  | "tr"
  | "pl";

/** The webview's language (the system's) as one of the site's languages, English otherwise. */
export function badgeLocale(locale: string): BadgeLocale {
  const lower = locale.toLowerCase();
  if (lower.startsWith("zh-tw") || lower.startsWith("zh-hant") || lower.startsWith("zh-hk")) return "zh-TW";
  if (lower.startsWith("zh")) return "zh-CN";
  if (lower.startsWith("pt")) return "pt-BR";
  for (const code of ["ja", "ko", "es", "de", "fr", "ru", "vi", "tr", "pl"] as const) {
    if (lower.startsWith(code)) return code;
  }
  return "en";
}

/** Before the chance a reroll beats the best card on screen. */
const REROLL_LABELS: Record<BadgeLocale, string> = {
  en: "Reroll beats best",
  "zh-TW": "重骰勝過最佳",
  "zh-CN": "重掷胜过最佳",
  ja: "リロールで最良超え",
  ko: "리롤로 최고 초과",
  es: "Reroll supera al mejor",
  "pt-BR": "Reroll supera o melhor",
  de: "Reroll schlägt Bestes",
  fr: "Relance bat le meilleur",
  ru: "Реролл лучше лучшего",
  vi: "Đổi vượt thẻ tốt nhất",
  tr: "Yenileme en iyiyi geçer",
  pl: "Losowanie bije najlepszą",
};

export function localizedRerollLabel(locale: string): string {
  return REROLL_LABELS[badgeLocale(locale)];
}

const PICK_WR: Record<BadgeLocale, (pick: number) => string> = {
  en: (n) => `Pick ${n} WR`,
  "zh-TW": (n) => `第${n}輪 WR`,
  "zh-CN": (n) => `第${n}轮 WR`,
  ja: (n) => `${n}回目 WR`,
  ko: (n) => `${n}번째 WR`,
  es: (n) => `Elección ${n} WR`,
  "pt-BR": (n) => `Escolha ${n} WR`,
  de: (n) => `Pick ${n} WR`,
  fr: (n) => `Choix ${n} WR`,
  ru: (n) => `Выбор ${n} WR`,
  vi: (n) => `Lượt ${n} WR`,
  tr: (n) => `${n}. seçim WR`,
  pl: (n) => `Wybór ${n} WR`,
};

/** The win rate's label: for pick `pick` when it is that pick's number, else plain. */
export function localizedWinRateLabel(locale: string, pick: number | null): string {
  return pick === null ? "WR" : PICK_WR[badgeLocale(locale)](pick);
}

/**
 * The label before a card's lift over the champion's own average: `pick`
 * when the number is for the pick on screen, `allPicks` when it is the
 * all-picks number (that pick has too few games, or the screen is an extra
 * one), so the fallback is never silent.
 */
const LIFT_LABELS: Record<BadgeLocale, { pick: string; allPicks: string }> = {
  en: { pick: "vs own avg", allPicks: "All picks · vs own avg" },
  "zh-TW": { pick: "vs 自己平均", allPicks: "全輪 vs 自己平均" },
  "zh-CN": { pick: "vs 自身平均", allPicks: "全轮 vs 自身平均" },
  ja: { pick: "自身平均比", allPicks: "全体・自身平均比" },
  ko: { pick: "자기 평균 대비", allPicks: "전체 · 자기 평균 대비" },
  es: { pick: "vs su media", allPicks: "Todas · vs su media" },
  "pt-BR": { pick: "vs média própria", allPicks: "Todas · vs média própria" },
  de: { pick: "vs. eigener Schnitt", allPicks: "Alle Picks · vs. eigener Schnitt" },
  fr: { pick: "vs sa moyenne", allPicks: "Tous choix · vs sa moyenne" },
  ru: { pick: "к своему среднему", allPicks: "Все выборы · к своему среднему" },
  vi: { pick: "so với TB riêng", allPicks: "Mọi lượt · so với TB riêng" },
  tr: { pick: "kendi ort. göre", allPicks: "Tüm seçimler · kendi ort. göre" },
  pl: { pick: "vs własna średnia", allPicks: "Wszystkie · vs własna średnia" },
};

export function localizedLiftLabel(locale: string, allPicks: boolean): string {
  const labels = LIFT_LABELS[badgeLocale(locale)];
  return allPicks ? labels.allPicks : labels.pick;
}

/** When the two best cards are within noise: the data cannot name a winner. */
const TIE_NOTES: Record<BadgeLocale, string> = {
  en: "Top cards within noise",
  "zh-TW": "差距在誤差內",
  "zh-CN": "差距在误差内",
  ja: "差は誤差の範囲",
  ko: "차이는 오차 범위",
  es: "Dentro del margen de error",
  "pt-BR": "Dentro da margem de erro",
  de: "Innerhalb der Fehlermarge",
  fr: "Dans la marge d'erreur",
  ru: "В пределах погрешности",
  vi: "Chênh lệch trong sai số",
  tr: "Fark hata payı içinde",
  pl: "Różnica w granicach błędu",
};

export function localizedTieNote(locale: string): string {
  return TIE_NOTES[badgeLocale(locale)];
}

/** Credits ARAMKit and names its patch, shown while that differs from the game's. */
const DATA_PATCH: Record<BadgeLocale, (patch: string) => string> = {
  en: (p) => `ARAMKit ${p} data`,
  "zh-TW": (p) => `ARAMKit ${p} 資料`,
  "zh-CN": (p) => `ARAMKit ${p} 数据`,
  ja: (p) => `ARAMKit ${p} データ`,
  ko: (p) => `ARAMKit ${p} 데이터`,
  es: (p) => `Datos de ARAMKit ${p}`,
  "pt-BR": (p) => `Dados do ARAMKit ${p}`,
  de: (p) => `ARAMKit-Daten ${p}`,
  fr: (p) => `Données ARAMKit ${p}`,
  ru: (p) => `Данные ARAMKit ${p}`,
  vi: (p) => `Dữ liệu ARAMKit ${p}`,
  tr: (p) => `ARAMKit ${p} verisi`,
  pl: (p) => `Dane ARAMKit ${p}`,
};

export function localizedDataPatch(locale: string, patch: string): string {
  return DATA_PATCH[badgeLocale(locale)](patch);
}

/**
 * A card with no grade yet (new this patch, or under 400 games for the
 * champion): a short word for the frame and a line saying the grade comes on
 * its own once there is data, since the overlay fetches grades every game.
 */
const PENDING_LABELS: Record<BadgeLocale, { word: string; note: string }> = {
  en: { word: "Soon", note: "Collecting data · grade shows once it's in" },
  "zh-TW": { word: "收集中", note: "資料收集中，有資料後自動顯示評級" },
  "zh-CN": { word: "收集中", note: "数据收集中，有数据后自动显示评级" },
  ja: { word: "収集中", note: "データ収集中・揃い次第評価を表示" },
  ko: { word: "수집 중", note: "데이터 수집 중 · 준비되면 등급 표시" },
  es: { word: "Pronto", note: "Reuniendo datos · la nota aparecerá sola" },
  "pt-BR": { word: "Em breve", note: "Coletando dados · a nota aparece sozinha" },
  de: { word: "Bald", note: "Daten werden gesammelt · Note folgt automatisch" },
  fr: { word: "Bientôt", note: "Collecte en cours · la note s'affichera seule" },
  ru: { word: "Скоро", note: "Сбор данных · оценка появится сама" },
  vi: { word: "Sắp có", note: "Đang thu thập · hạng sẽ tự hiện khi đủ dữ liệu" },
  tr: { word: "Yakında", note: "Veri toplanıyor · not kendiliğinden gelir" },
  pl: { word: "Wkrótce", note: "Zbieranie danych · ocena pojawi się sama" },
};

/** The same for an augment new in the patch being played: no data can exist yet. */
const NEW_LABELS: Record<BadgeLocale, { word: string; note: string }> = {
  en: { word: "New", note: "New this patch · no data yet" },
  "zh-TW": { word: "新", note: "本版本新增 · 尚無資料" },
  "zh-CN": { word: "新", note: "本版本新增 · 暂无数据" },
  ja: { word: "新規", note: "今パッチで追加・データなし" },
  ko: { word: "신규", note: "이번 패치 추가 · 데이터 없음" },
  es: { word: "Nuevo", note: "Nuevo en este parche · aún sin datos" },
  "pt-BR": { word: "Novo", note: "Novo neste patch · ainda sem dados" },
  de: { word: "Neu", note: "Neu in diesem Patch · noch keine Daten" },
  fr: { word: "Nouveau", note: "Nouveau ce patch · pas encore de données" },
  ru: { word: "Новое", note: "Новое в патче · данных пока нет" },
  vi: { word: "Mới", note: "Mới trong bản này · chưa có dữ liệu" },
  tr: { word: "Yeni", note: "Bu yamada yeni · henüz veri yok" },
  pl: { word: "Nowe", note: "Nowość w patchu · brak danych" },
};

export function localizedPending(locale: string, newThisPatch = false): { word: string; note: string } {
  return (newThisPatch ? NEW_LABELS : PENDING_LABELS)[badgeLocale(locale)];
}

/** The build strip's labels. */
const STRIP_LABELS: Record<
  BadgeLocale,
  { core: string; next: string; boots: string; start: string; mostBuilt: string }
> = {
  en: { core: "Core build", next: "Next", boots: "Boots", start: "Start", mostBuilt: "Most built" },
  "zh-TW": { core: "核心路線", next: "下一件", boots: "鞋子", start: "開局", mostBuilt: "最多人出" },
  "zh-CN": { core: "核心路线", next: "下一件", boots: "鞋子", start: "开局", mostBuilt: "最多人出" },
  ja: { core: "コアビルド", next: "次に買う", boots: "ブーツ", start: "初期", mostBuilt: "最多ビルド" },
  ko: { core: "핵심 빌드", next: "다음 구매", boots: "신발", start: "시작", mostBuilt: "최다 빌드" },
  es: { core: "Build principal", next: "Siguiente", boots: "Botas", start: "Inicio", mostBuilt: "Más usada" },
  "pt-BR": { core: "Build principal", next: "Próximo", boots: "Botas", start: "Início", mostBuilt: "Mais usada" },
  de: { core: "Kern-Build", next: "Als Nächstes", boots: "Stiefel", start: "Start", mostBuilt: "Meistgebaut" },
  fr: { core: "Build principal", next: "Ensuite", boots: "Bottes", start: "Départ", mostBuilt: "Plus jouée" },
  ru: { core: "Основная сборка", next: "Далее", boots: "Сапоги", start: "Старт", mostBuilt: "Чаще всего" },
  vi: { core: "Lối lên đồ chính", next: "Tiếp theo", boots: "Giày", start: "Khởi đầu", mostBuilt: "Phổ biến nhất" },
  tr: { core: "Ana dizilim", next: "Sıradaki", boots: "Botlar", start: "Başlangıç", mostBuilt: "En çok yapılan" },
  pl: { core: "Główny build", next: "Następny", boots: "Buty", start: "Start", mostBuilt: "Najczęstszy" },
};

export function localizedStripLabels(locale: string) {
  return STRIP_LABELS[badgeLocale(locale)];
}

/** 54.25 → "54.3%". */
export const formatRate = (value: number) => `${value.toFixed(1)}%`;
