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
    "no-data": "No data yet",
  },
  "zh-TW": {
    hot: "極佳",
    strong: "強勢",
    steady: "穩定",
    average: "普通",
    weak: "警示",
    "no-data": "尚無數據",
  },
  "zh-CN": {
    hot: "极佳",
    strong: "强势",
    steady: "稳定",
    average: "普通",
    weak: "警示",
    "no-data": "暂无数据",
  },
  ja: {
    hot: "最適",
    strong: "強力",
    steady: "安定",
    average: "平均",
    weak: "警告",
    "no-data": "データ未集計",
  },
  ko: {
    hot: "최상",
    strong: "강력",
    steady: "안정",
    average: "보통",
    weak: "경고",
    "no-data": "데이터 없음",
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

/** The site's 13 languages; the badges speak all of them. */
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

/** "Pick 2", before the metric: the round a rate is for. */
const PICK_PREFIX: Record<BadgeLocale, (pick: number) => string> = {
  en: (n) => `Pick ${n}`,
  "zh-TW": (n) => `第${n}輪`,
  "zh-CN": (n) => `第${n}轮`,
  ja: (n) => `${n}回目`,
  ko: (n) => `${n}번째`,
  es: (n) => `Elección ${n}`,
  "pt-BR": (n) => `Escolha ${n}`,
  de: (n) => `Pick ${n}`,
  fr: (n) => `Choix ${n}`,
  ru: (n) => `Выбор ${n}`,
  vi: (n) => `Lượt ${n}`,
  tr: (n) => `${n}. seçim`,
  pl: (n) => `Wybór ${n}`,
};

const rateLabel = (locale: string, pick: number | null, metric: string) =>
  pick === null ? metric : `${PICK_PREFIX[badgeLocale(locale)](pick)} ${metric}`;

/** The win rate's label: for pick `pick` when it is that pick's number, else plain. */
export function localizedWinRateLabel(locale: string, pick: number | null): string {
  return rateLabel(locale, pick, "WR");
}

/** The pick rate's label, the same way. */
export function localizedPickRateLabel(locale: string, pick: number | null): string {
  return rateLabel(locale, pick, "PR");
}

/** What the chip after a reroll compares the new card with. */
const SWAP_LABELS: Record<BadgeLocale, string> = {
  en: "vs previous card",
  "zh-TW": "較上一張",
  "zh-CN": "较上一张",
  ja: "前のカードとの差",
  ko: "이전 카드 대비",
  es: "vs carta anterior",
  "pt-BR": "vs carta anterior",
  de: "ggü. vorheriger Karte",
  fr: "vs carte précédente",
  ru: "к прежней карте",
  vi: "so với thẻ trước",
  tr: "önceki karta göre",
  pl: "wobec poprzedniej karty",
};

export function localizedSwapLabel(locale: string): string {
  return SWAP_LABELS[badgeLocale(locale)];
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

/**
 * A card with no grade that the site's catalog dates to this patch: it has no
 * games yet, so say that it is new and has no data, not just "collecting".
 * Only used when the site marks the card `newThisPatch`; never inferred from
 * the missing grade.
 */
const FRESH_LABELS: Record<BadgeLocale, { word: string; note: string }> = {
  en: { word: "New", note: "New this patch · no data yet" },
  "zh-TW": { word: "新增", note: "本版本新增，尚無數據" },
  "zh-CN": { word: "新增", note: "本版本新增，暂无数据" },
  ja: { word: "新規", note: "今パッチの新規・データはまだありません" },
  ko: { word: "신규", note: "이번 패치 신규 · 아직 데이터 없음" },
  es: { word: "Nuevo", note: "Nuevo en este parche · aún sin datos" },
  "pt-BR": { word: "Novo", note: "Novo neste patch · ainda sem dados" },
  de: { word: "Neu", note: "Neu in diesem Patch · noch keine Daten" },
  fr: { word: "Nouveau", note: "Nouveau dans ce patch · pas encore de données" },
  ru: { word: "Новое", note: "Новинка патча · данных пока нет" },
  vi: { word: "Mới", note: "Mới ở bản này · chưa có dữ liệu" },
  tr: { word: "Yeni", note: "Bu yamada yeni · henüz veri yok" },
  pl: { word: "Nowe", note: "Nowość w tej łatce · brak danych" },
};

export function localizedPending(locale: string, fresh = false): { word: string; note: string } {
  return (fresh ? FRESH_LABELS : PENDING_LABELS)[badgeLocale(locale)];
}

/**
 * When the champion's live rates could not be fetched the badges carry the
 * grade alone; this says so, so a missing win rate is not taken for a bug.
 * `tail` is what the badges still show.
 */
const RATES_DOWN_LABELS: Record<BadgeLocale, { head: string; tail: string }> = {
  en: { head: "Live rates unavailable", tail: "grades only" },
  "zh-TW": { head: "即時勝率暫時無法取得", tail: "僅顯示評級" },
  "zh-CN": { head: "实时胜率暂时无法获取", tail: "仅显示评级" },
  ja: { head: "リアルタイムの勝率を取得できません", tail: "評価のみ表示" },
  ko: { head: "실시간 승률을 불러오지 못했어요", tail: "등급만 표시" },
  es: { head: "Tasas en vivo no disponibles", tail: "solo notas" },
  "pt-BR": { head: "Taxas ao vivo indisponíveis", tail: "só as notas" },
  de: { head: "Live-Raten nicht verfügbar", tail: "nur Noten" },
  fr: { head: "Taux en direct indisponibles", tail: "notes seules" },
  ru: { head: "Живые показатели недоступны", tail: "только оценки" },
  vi: { head: "Chưa có tỉ lệ trực tiếp", tail: "chỉ hiện hạng" },
  tr: { head: "Canlı oranlar alınamadı", tail: "yalnızca notlar" },
  pl: { head: "Dane na żywo niedostępne", tail: "tylko oceny" },
};

/** The line for a failed rates fetch; `error` is the backend's text, whose HTTP status is shown when it has one. */
export function localizedRatesDown(locale: string, error: string): string {
  const { head, tail } = RATES_DOWN_LABELS[badgeLocale(locale)];
  const status = /\bHTTP \d{3}\b/.exec(error)?.[0];
  return `${head}${status ? ` (${status})` : ""} · ${tail}`;
}

/** The champion select panel's words. */
interface ChampSelectLabels {
  own: string;
  /** The bench's heading, saying the numbers beside it are against the player's own champion. */
  bench: string;
  team: string;
  /** What the team's number is, and that it is the player's side only. */
  teamNote: string;
  build: string;
  /** When the site's champion numbers could not be fetched. */
  unavailable: string;
  /** Above the names of the build sets the overlay put into the game's shop. */
  inShop: string;
}

const CHAMP_SELECT_LABELS: Record<BadgeLocale, ChampSelectLabels> = {
  en: {
    own: "Your champion",
    bench: "Bench (vs yours)",
    team: "Your team",
    teamNote: "average champion WR · your side only",
    build: "Build path",
    unavailable: "Champion strength unavailable",
    inShop: "Added to the shop's item sets",
  },
  "zh-TW": {
    own: "你的英雄",
    bench: "可使用的英雄（與你相比）",
    team: "我方隊伍",
    teamNote: "英雄平均勝率・僅我方",
    build: "出裝路線",
    unavailable: "英雄強度暫時無法取得",
    inShop: "已加入商店裝備方案",
  },
  "zh-CN": {
    own: "你的英雄",
    bench: "可用英雄（与你相比）",
    team: "我方队伍",
    teamNote: "英雄平均胜率・仅我方",
    build: "出装路线",
    unavailable: "英雄强度暂时无法获取",
    inShop: "已加入商店装备方案",
  },
  ja: {
    own: "あなたのチャンピオン",
    bench: "ベンチ（比較）",
    team: "味方チーム",
    teamNote: "チャンピオン平均勝率・味方のみ",
    build: "ビルドの順番",
    unavailable: "チャンピオンの強さを取得できません",
    inShop: "ショップのアイテムセットに追加済み",
  },
  ko: {
    own: "내 챔피언",
    bench: "벤치 (내 챔피언 대비)",
    team: "우리 팀",
    teamNote: "챔피언 평균 승률 · 아군만",
    build: "빌드 순서",
    unavailable: "챔피언 강도를 불러오지 못했어요",
    inShop: "상점 아이템 세트에 추가됨",
  },
  es: {
    own: "Tu campeón",
    bench: "Banquillo (vs el tuyo)",
    team: "Tu equipo",
    teamNote: "WR medio de campeones · solo tu bando",
    build: "Orden de build",
    unavailable: "Fuerza de campeones no disponible",
    inShop: "Añadido a los conjuntos de objetos de la tienda",
  },
  "pt-BR": {
    own: "Seu campeão",
    bench: "Banco (vs o seu)",
    team: "Seu time",
    teamNote: "WR médio dos campeões · só seu lado",
    build: "Ordem da build",
    unavailable: "Força dos campeões indisponível",
    inShop: "Adicionado aos conjuntos de itens da loja",
  },
  de: {
    own: "Dein Champion",
    bench: "Bank (ggü. deinem)",
    team: "Dein Team",
    teamNote: "Ø Champion-WR · nur dein Team",
    build: "Build-Reihenfolge",
    unavailable: "Champion-Stärke nicht verfügbar",
    inShop: "Zu den Item-Sets im Shop hinzugefügt",
  },
  fr: {
    own: "Ton champion",
    bench: "Banc (vs le tien)",
    team: "Ton équipe",
    teamNote: "WR moyen des champions · ton camp seul",
    build: "Ordre de build",
    unavailable: "Force des champions indisponible",
    inShop: "Ajouté aux ensembles d'objets de la boutique",
  },
  ru: {
    own: "Твой чемпион",
    bench: "Запас (к твоему)",
    team: "Твоя команда",
    teamNote: "средний WR чемпионов · только союзники",
    build: "Порядок сборки",
    unavailable: "Сила чемпионов недоступна",
    inShop: "Добавлено в наборы предметов магазина",
  },
  vi: {
    own: "Tướng của bạn",
    bench: "Dự bị (so với bạn)",
    team: "Đội của bạn",
    teamNote: "WR trung bình của tướng · chỉ đội bạn",
    build: "Lối lên đồ",
    unavailable: "Chưa có sức mạnh tướng",
    inShop: "Đã thêm vào bộ trang bị trong cửa hàng",
  },
  tr: {
    own: "Şampiyonun",
    bench: "Yedek (seninkine göre)",
    team: "Takımın",
    teamNote: "şampiyon ort. WR · yalnızca takımın",
    build: "Eşya sırası",
    unavailable: "Şampiyon gücü alınamadı",
    inShop: "Mağazanın eşya setlerine eklendi",
  },
  pl: {
    own: "Twój bohater",
    bench: "Ławka (wobec twojego)",
    team: "Twoja drużyna",
    teamNote: "średni WR bohaterów · tylko twoja strona",
    build: "Kolejność przedmiotów",
    unavailable: "Siła bohaterów niedostępna",
    inShop: "Dodano do zestawów przedmiotów w sklepie",
  },
};

export function localizedChampSelect(locale: string): ChampSelectLabels {
  return CHAMP_SELECT_LABELS[badgeLocale(locale)];
}

/** The block titles of the item set shown in the game's shop. */
export interface ItemSetLabels {
  start: string;
  boots: string;
  core: string;
  mostBuilt: string;
  later: string;
  /** The build card's heading, before the family's name. */
  build: string;
  /** The first core item the player does not hold yet. */
  next: string;
  /** The player has the gold for it. */
  canBuy: string;
  /** How much gold is still missing for it. */
  short: (gold: string) => string;
  /** The family's other cores, under the one in buy order. */
  otherCores: string;
  /** High-synergy items for the active/offered augments. */
  augmentSynergy: string;
}

const ITEM_SET_LABELS: Record<BadgeLocale, ItemSetLabels> = {
  en: {
    start: "Start",
    boots: "Boots",
    core: "Core build",
    mostBuilt: "Most built",
    later: "Later",
    build: "Build",
    next: "Next",
    canBuy: "Can buy now",
    short: (gold) => `${gold} gold short`,
    otherCores: "Other cores",
    augmentSynergy: "Augment synergy",
  },
  "zh-TW": {
    start: "開局",
    boots: "鞋子",
    core: "核心路線",
    mostBuilt: "最多人出",
    later: "後期",
    build: "出裝",
    next: "下一件",
    canBuy: "現在買得起",
    short: (gold) => `還差 ${gold} 金`,
    otherCores: "其他核心",
    augmentSynergy: "增幅搭配裝備",
  },
  "zh-CN": {
    start: "开局",
    boots: "鞋子",
    core: "核心路线",
    mostBuilt: "最多人出",
    later: "后期",
    build: "出装",
    next: "下一件",
    canBuy: "现在买得起",
    short: (gold) => `还差 ${gold} 金`,
    otherCores: "其他核心",
    augmentSynergy: "强化搭配装备",
  },
  ja: {
    start: "初期",
    boots: "ブーツ",
    core: "コアビルド",
    mostBuilt: "最多ビルド",
    later: "後半",
    build: "ビルド",
    next: "次",
    canBuy: "今すぐ買える",
    short: (gold) => `あと ${gold} ゴールド`,
    otherCores: "他のコア",
    augmentSynergy: "オーグメント相性",
  },
  ko: {
    start: "시작",
    boots: "신발",
    core: "핵심 빌드",
    mostBuilt: "최다 빌드",
    later: "후반",
    build: "빌드",
    next: "다음",
    canBuy: "지금 구매 가능",
    short: (gold) => `${gold} 골드 부족`,
    otherCores: "다른 핵심 빌드",
    augmentSynergy: "증강 시너지 아이템",
  },
  es: {
    start: "Inicio",
    boots: "Botas",
    core: "Build principal",
    mostBuilt: "Más usada",
    later: "Después",
    build: "Build",
    next: "Siguiente",
    canBuy: "Ya puedes comprarlo",
    short: (gold) => `Faltan ${gold} de oro`,
    otherCores: "Otros núcleos",
    augmentSynergy: "Sinergia de aumento",
  },
  "pt-BR": {
    start: "Início",
    boots: "Botas",
    core: "Build principal",
    mostBuilt: "Mais usada",
    later: "Depois",
    build: "Build",
    next: "Próximo",
    canBuy: "Já dá para comprar",
    short: (gold) => `Faltam ${gold} de ouro`,
    otherCores: "Outros núcleos",
    augmentSynergy: "Sinergia de aprimoramento",
  },
  de: {
    start: "Start",
    boots: "Stiefel",
    core: "Kern-Build",
    mostBuilt: "Meistgebaut",
    later: "Später",
    build: "Build",
    next: "Als Nächstes",
    canBuy: "Jetzt kaufbar",
    short: (gold) => `Noch ${gold} Gold`,
    otherCores: "Weitere Kern-Builds",
    augmentSynergy: "Augmentierungs-Synergie",
  },
  fr: {
    start: "Départ",
    boots: "Bottes",
    core: "Build principal",
    mostBuilt: "Plus jouée",
    later: "Ensuite",
    build: "Build",
    next: "Suivant",
    canBuy: "Achetable maintenant",
    short: (gold) => `Il manque ${gold} or`,
    otherCores: "Autres cœurs",
    augmentSynergy: "Synergie d'augment",
  },
  ru: {
    start: "Старт",
    boots: "Сапоги",
    core: "Основная сборка",
    mostBuilt: "Чаще всего",
    later: "Позже",
    build: "Сборка",
    next: "Следующий",
    canBuy: "Можно купить",
    short: (gold) => `Не хватает ${gold} золота`,
    otherCores: "Другие сборки",
    augmentSynergy: "Синергия с аугментацией",
  },
  vi: {
    start: "Khởi đầu",
    boots: "Giày",
    core: "Lối lên đồ chính",
    mostBuilt: "Phổ biến nhất",
    later: "Về sau",
    build: "Lên đồ",
    next: "Món tiếp theo",
    canBuy: "Mua được ngay",
    short: (gold) => `Còn thiếu ${gold} vàng`,
    otherCores: "Lõi khác",
    augmentSynergy: "Trang bị hợp Lõi",
  },
  tr: {
    start: "Başlangıç",
    boots: "Botlar",
    core: "Ana dizilim",
    mostBuilt: "En çok yapılan",
    later: "Sonra",
    build: "Dizilim",
    next: "Sıradaki",
    canBuy: "Şimdi alınabilir",
    short: (gold) => `${gold} altın eksik`,
    otherCores: "Diğer ana dizilimler",
    augmentSynergy: "Eklenti sinerjisi",
  },
  pl: {
    start: "Start",
    boots: "Buty",
    core: "Główny build",
    mostBuilt: "Najczęstszy",
    later: "Później",
    build: "Build",
    next: "Następny",
    canBuy: "Stać cię teraz",
    short: (gold) => `Brakuje ${gold} złota`,
    otherCores: "Inne rdzenie",
    augmentSynergy: "Synergia z ulepszeniem",
  },
};

export function localizedItemSetLabels(locale: string): ItemSetLabels {
  return ITEM_SET_LABELS[badgeLocale(locale)];
}

/**
 * Augment pairs (model/combos.ts): the champion select panel's heading and
 * most-played mark (the site's words, messages `pairs` / `mostPlayed`), and the
 * badge's word before the partner a card pairs with.
 */
const PAIR_LABELS: Record<BadgeLocale, { title: string; mostPlayed: string; combo: string }> = {
  en: { title: "Best augment pairs", mostPlayed: "Most played", combo: "Combo" },
  "zh-TW": { title: "最佳增幅裝置組合", mostPlayed: "最多人用", combo: "組合" },
  "zh-CN": { title: "最佳强化符文组合", mostPlayed: "最多人用", combo: "组合" },
  ja: { title: "ベストなオーグメントの組み合わせ", mostPlayed: "最多", combo: "組み合わせ" },
  ko: { title: "최고의 증강 조합", mostPlayed: "가장 많이 사용", combo: "조합" },
  es: { title: "Mejores pares de aumentos", mostPlayed: "Más jugado", combo: "Combo" },
  "pt-BR": { title: "Melhores pares de Aprimoramentos", mostPlayed: "Mais jogado", combo: "Combo" },
  de: { title: "Beste Augmentierungspaare", mostPlayed: "Am häufigsten gespielt", combo: "Kombo" },
  fr: { title: "Meilleures paires d'augments", mostPlayed: "Le plus joué", combo: "Combo" },
  ru: { title: "Лучшие пары аугментаций", mostPlayed: "Чаще всего", combo: "Комбо" },
  vi: { title: "Cặp Lõi Nâng Cấp tốt nhất", mostPlayed: "Dùng nhiều nhất", combo: "Combo" },
  tr: { title: "En iyi eklenti ikilileri", mostPlayed: "En çok oynanan", combo: "Kombo" },
  pl: { title: "Najlepsze pary ulepszeń", mostPlayed: "Najczęściej grane", combo: "Kombo" },
};

/**
 * A card's play direction (model/direction.ts): the word before the build
 * family its games built, the mark saying whether it stays on the direction
 * of the augments already taken, the case for it in shares of games (`why`:
 * with the augment, and the champion's usual when known), and the word before
 * the other augments leading the same way. `most` stands for `title` on a card
 * with no direction that shows what most of its games built instead.
 */
export interface DirectionLabels {
  title: string;
  most: string;
  same: string;
  other: string;
  why: (share: string, usual: string | null) => string;
  partners: string;
}

const DIRECTION_LABELS: Record<BadgeLocale, DirectionLabels> = {
  en: {
    title: "Path",
    most: "Most built",
    same: "Your path",
    other: "New path",
    why: (s, u) => `${s} with it build this${u ? ` · usually ${u}` : ""}`,
    partners: "Also leads here",
  },
  "zh-TW": {
    title: "方向",
    most: "多數出裝",
    same: "同手上",
    other: "換方向",
    why: (s, u) => `拿它的 ${s} 這樣出${u ? `・平常 ${u}` : ""}`,
    partners: "同路",
  },
  "zh-CN": {
    title: "方向",
    most: "多数出装",
    same: "同手上",
    other: "换方向",
    why: (s, u) => `拿它的 ${s} 这样出${u ? `・平时 ${u}` : ""}`,
    partners: "同路",
  },
  ja: {
    title: "方向",
    most: "主な構成",
    same: "今と同じ",
    other: "方向転換",
    why: (s, u) => `取得時 ${s} がこの構成${u ? `・普段 ${u}` : ""}`,
    partners: "同じ方向",
  },
  ko: {
    title: "방향",
    most: "주력 빌드",
    same: "현재와 같음",
    other: "방향 전환",
    why: (s, u) => `선택 시 ${s}가 이 빌드${u ? ` · 평소 ${u}` : ""}`,
    partners: "같은 방향",
  },
  es: {
    title: "Ruta",
    most: "Lo más común",
    same: "Tu ruta",
    other: "Nueva ruta",
    why: (s, u) => `${s} con este va así${u ? ` · normalmente ${u}` : ""}`,
    partners: "Misma ruta",
  },
  "pt-BR": {
    title: "Rota",
    most: "Mais comum",
    same: "Sua rota",
    other: "Nova rota",
    why: (s, u) => `${s} com ele vai assim${u ? ` · normalmente ${u}` : ""}`,
    partners: "Mesma rota",
  },
  de: {
    title: "Richtung",
    most: "Meist gebaut",
    same: "Deine Richtung",
    other: "Neue Richtung",
    why: (s, u) => `${s} damit bauen so${u ? ` · sonst ${u}` : ""}`,
    partners: "Gleiche Richtung",
  },
  fr: {
    title: "Voie",
    most: "Le plus joué",
    same: "Ta voie",
    other: "Nouvelle voie",
    why: (s, u) => `${s} avec lui vont ainsi${u ? ` · d'habitude ${u}` : ""}`,
    partners: "Même voie",
  },
  ru: {
    title: "Путь",
    most: "Чаще всего",
    same: "Ваш путь",
    other: "Новый путь",
    why: (s, u) => `${s} с ним идут так${u ? ` · обычно ${u}` : ""}`,
    partners: "Тот же путь",
  },
  vi: {
    title: "Hướng",
    most: "Phổ biến nhất",
    same: "Đúng hướng",
    other: "Đổi hướng",
    why: (s, u) => `${s} lấy nó đi hướng này${u ? ` · thường ${u}` : ""}`,
    partners: "Cùng hướng",
  },
  tr: {
    title: "Yön",
    most: "En yaygın",
    same: "Senin yönün",
    other: "Yeni yön",
    why: (s, u) => `Alanların ${s} böyle${u ? ` · normalde ${u}` : ""}`,
    partners: "Aynı yön",
  },
  pl: {
    title: "Kierunek",
    most: "Najczęściej",
    same: "Twój kierunek",
    other: "Nowy kierunek",
    why: (s, u) => `${s} z nim gra tak${u ? ` · zwykle ${u}` : ""}`,
    partners: "Ten sam kierunek",
  },
};

export function localizedDirectionLabels(locale: string): DirectionLabels {
  return DIRECTION_LABELS[badgeLocale(locale)];
}

/** Before the items an offered augment pays off, on its badge. */
const ITEMS_LABELS: Record<BadgeLocale, string> = {
  en: "Items",
  "zh-TW": "出裝",
  "zh-CN": "出装",
  ja: "アイテム",
  ko: "아이템",
  es: "Objetos",
  "pt-BR": "Itens",
  de: "Items",
  fr: "Objets",
  ru: "Предметы",
  vi: "Trang bị",
  tr: "Eşyalar",
  pl: "Przedmioty",
};

export function localizedItemsLabel(locale: string): string {
  return ITEMS_LABELS[badgeLocale(locale)];
}

export function localizedPairLabels(locale: string): { title: string; mostPlayed: string; combo: string } {
  return PAIR_LABELS[badgeLocale(locale)];
}

/**
 * One decimal in the player's number style, never grouped: 3.0 in English,
 * 3,0 in German. `toFixed` wrote a point in every language.
 */
export function formatOneDecimal(value: number, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false }).format(value);
  } catch {
    return value.toFixed(1);
  }
}

/** 54.25 → "54.3%" in English, "54,3%" in German, "54,3 %" in French. */
export function formatRate(value: number, locale: string): string {
  const number = formatOneDecimal(value, locale);
  return /^fr\b/.test(locale) ? `${number} %` : `${number}%`;
}

/** Whole gold in the player's number format (1,234 / 1 234 / 1.234). */
export function formatGold(value: number, locale: string): string {
  const whole = Math.max(0, Math.round(value));
  try {
    return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(whole);
  } catch {
    return String(whole);
  }
}

/**
 * A chance from 0 to 1 as a percent with one decimal, like the win rate beside it: the reroll chance moves in
 * steps of one card in the pool (1 of 30 is 3.3%), so a whole number read 3.3% as "3%" and a rarer one as "0%".
 * Only a chance of exactly 0 or 1 (nothing can beat the best card, or everything does) is plain.
 */
export const formatChance = (chance: number, locale: string) =>
  chance === 0 ? "0%" : chance === 1 ? "100%" : formatRate(chance * 100, locale);
