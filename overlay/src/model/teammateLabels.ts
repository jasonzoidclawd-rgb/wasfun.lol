// The "本隊五人" table's words in the site's 13 languages (champselect/TeammateTable.tsx).

import { badgeLocale, type BadgeLocale } from "./presentation";

export interface TeammateLabels {
  /** Beside the player's own row. */
  me: string;
  /** A player who hides their name (streamer mode). */
  hidden: string;
  loading: string;
  /** Fewer than MIN_GAMES recent Mayhem games. */
  fewGames: string;
  score: (score: string, games: number) => string;
  /** Best first: 大哥, 上等馬, 中等馬, 混子, 下等馬. */
  ranks: [string, string, string, string, string];
  note: string;
  /** Their average share of their side's damage, and their champions' average share; whole percents. */
  share: (player: number, champion: number) => string;
  /** One decimal, already formatted. */
  kda: (value: string) => string;
  /** buildBand, best first: usual, off-meta, all over the place. */
  builds: [string, string, string];
  /** Between the parts of a row's detail line. */
  sep: string;
}

const LABELS: Record<BadgeLocale, TeammateLabels> = {
  en: {
    me: "You",
    hidden: "Hidden",
    loading: "Loading…",
    fewGames: "Too few games",
    score: (score, games) => `${score} · ${games} games`,
    ranks: ["Ace", "Strong", "Average", "Coasting", "Weak"],
    note: "recent Mayhem games · vs champion averages · this PC only",
    share: (p, c) => `Dmg ${p}% (avg ${c}%)`,
    kda: (v) => `KDA ${v}`,
    builds: ["Build: usual", "Build: off-meta", "Build: random"],
    sep: " · ",
  },
  "zh-TW": {
    me: "我",
    hidden: "已隱藏",
    loading: "讀取中…",
    fewGames: "場數不足",
    score: (score, games) => `${score} 分・${games} 場`,
    ranks: ["大哥", "上等馬", "中等馬", "混子", "下等馬"],
    note: "近期大混戰・對比英雄平均・只在本機顯示",
    share: (p, c) => `輸出 ${p}%（平均 ${c}%）`,
    kda: (v) => `KDA ${v}`,
    builds: ["出裝 常規", "出裝 偏門", "出裝 亂出"],
    sep: "・",
  },
  "zh-CN": {
    me: "我",
    hidden: "已隐藏",
    loading: "读取中…",
    fewGames: "场数不足",
    score: (score, games) => `${score} 分・${games} 场`,
    ranks: ["大哥", "上等马", "中等马", "混子", "下等马"],
    note: "近期海斗・对比英雄平均・仅在本机显示",
    share: (p, c) => `输出 ${p}%（平均 ${c}%）`,
    kda: (v) => `KDA ${v}`,
    builds: ["出装 常规", "出装 偏门", "出装 乱出"],
    sep: "・",
  },
  ja: {
    me: "自分",
    hidden: "非表示",
    loading: "読み込み中…",
    fewGames: "試合数不足",
    score: (score, games) => `${score}点・${games}試合`,
    ranks: ["エース", "上位", "中位", "下位", "最下位"],
    note: "最近のメイヘム・チャンピオン平均と比較・このPCのみ",
    share: (p, c) => `与ダメ ${p}%（平均 ${c}%）`,
    kda: (v) => `KDA ${v}`,
    builds: ["ビルド 定番", "ビルド 変則", "ビルド バラバラ"],
    sep: "・",
  },
  ko: {
    me: "나",
    hidden: "숨김",
    loading: "불러오는 중…",
    fewGames: "판수 부족",
    score: (score, games) => `${score}점 · ${games}판`,
    ranks: ["에이스", "상", "중", "하", "최하"],
    note: "최근 아수라장 · 챔피언 평균 대비 · 이 PC에서만",
    share: (p, c) => `피해 ${p}% (평균 ${c}%)`,
    kda: (v) => `KDA ${v}`,
    builds: ["빌드 정석", "빌드 비주류", "빌드 엉망"],
    sep: " · ",
  },
  es: {
    me: "Tú",
    hidden: "Oculto",
    loading: "Cargando…",
    fewGames: "Pocas partidas",
    score: (score, games) => `${score} · ${games} partidas`,
    ranks: ["As", "Fuerte", "Normal", "Flojo", "Débil"],
    note: "partidas recientes · vs medias del campeón · solo en este PC",
    share: (p, c) => `Daño ${p}% (media ${c}%)`,
    kda: (v) => `KDA ${v}`,
    builds: ["Build: habitual", "Build: poco común", "Build: sin sentido"],
    sep: " · ",
  },
  "pt-BR": {
    me: "Você",
    hidden: "Oculto",
    loading: "Carregando…",
    fewGames: "Poucas partidas",
    score: (score, games) => `${score} · ${games} partidas`,
    ranks: ["Ás", "Forte", "Médio", "Fraco", "Muito fraco"],
    note: "partidas recentes · vs médias do campeão · só neste PC",
    share: (p, c) => `Dano ${p}% (média ${c}%)`,
    kda: (v) => `KDA ${v}`,
    builds: ["Build: comum", "Build: alternativa", "Build: sem sentido"],
    sep: " · ",
  },
  de: {
    me: "Du",
    hidden: "Verborgen",
    loading: "Lädt…",
    fewGames: "Zu wenige Spiele",
    score: (score, games) => `${score} · ${games} Spiele`,
    ranks: ["Ass", "Stark", "Mittel", "Schwach", "Sehr schwach"],
    note: "letzte Spiele · vs. Champion-Schnitt · nur auf diesem PC",
    share: (p, c) => `Schaden ${p}% (Ø ${c}%)`,
    kda: (v) => `KDA ${v}`,
    builds: ["Build: üblich", "Build: ungewöhnlich", "Build: planlos"],
    sep: " · ",
  },
  fr: {
    me: "Toi",
    hidden: "Masqué",
    loading: "Chargement…",
    fewGames: "Trop peu de parties",
    score: (score, games) => `${score} · ${games} parties`,
    ranks: ["As", "Fort", "Moyen", "Faible", "Très faible"],
    note: "parties récentes · vs moyennes du champion · sur ce PC seulement",
    share: (p, c) => `Dégâts ${p}% (moy. ${c}%)`,
    kda: (v) => `KDA ${v}`,
    builds: ["Build : classique", "Build : atypique", "Build : n’importe quoi"],
    sep: " · ",
  },
  ru: {
    me: "Вы",
    hidden: "Скрыт",
    loading: "Загрузка…",
    fewGames: "Мало игр",
    score: (score, games) => `${score} · игр: ${games}`,
    ranks: ["Ас", "Сильный", "Средний", "Слабый", "Очень слабый"],
    note: "недавние игры · против средних чемпиона · только на этом ПК",
    share: (p, c) => `Урон ${p}% (ср. ${c}%)`,
    kda: (v) => `KDA ${v}`,
    builds: ["Сборка: обычная", "Сборка: необычная", "Сборка: беспорядочная"],
    sep: " · ",
  },
  vi: {
    me: "Bạn",
    hidden: "Ẩn",
    loading: "Đang tải…",
    fewGames: "Quá ít trận",
    score: (score, games) => `${score} · ${games} trận`,
    ranks: ["Át chủ bài", "Mạnh", "Trung bình", "Yếu", "Rất yếu"],
    note: "trận gần đây · so với trung bình tướng · chỉ trên máy này",
    share: (p, c) => `Sát thương ${p}% (TB ${c}%)`,
    kda: (v) => `KDA ${v}`,
    builds: ["Lên đồ: phổ biến", "Lên đồ: lạ", "Lên đồ: lung tung"],
    sep: " · ",
  },
  tr: {
    me: "Sen",
    hidden: "Gizli",
    loading: "Yükleniyor…",
    fewGames: "Az maç",
    score: (score, games) => `${score} · ${games} maç`,
    ranks: ["As", "Güçlü", "Orta", "Zayıf", "Çok zayıf"],
    note: "son maçlar · şampiyon ortalamasına göre · yalnızca bu bilgisayarda",
    share: (p, c) => `Hasar %${p} (ort. %${c})`,
    kda: (v) => `KDA ${v}`,
    builds: ["Eşya: olağan", "Eşya: alışılmadık", "Eşya: rastgele"],
    sep: " · ",
  },
  pl: {
    me: "Ty",
    hidden: "Ukryty",
    loading: "Wczytywanie…",
    fewGames: "Za mało gier",
    score: (score, games) => `${score} · gier: ${games}`,
    ranks: ["As", "Mocny", "Średni", "Słaby", "Bardzo słaby"],
    note: "ostatnie gry · vs średnie bohatera · tylko na tym komputerze",
    share: (p, c) => `Obrażenia ${p}% (śr. ${c}%)`,
    kda: (v) => `KDA ${v}`,
    builds: ["Build: typowy", "Build: nietypowy", "Build: przypadkowy"],
    sep: " · ",
  },
};

export function localizedTeammates(locale: string): TeammateLabels {
  return LABELS[badgeLocale(locale)];
}
