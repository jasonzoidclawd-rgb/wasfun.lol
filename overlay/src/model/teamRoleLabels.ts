// The team composition lines' words in the site's 13 languages
// (champselect/TeamRoles.tsx). Kept apart from presentation.ts so the panel's
// other labels stay as they are.

import { badgeLocale, type BadgeLocale } from "./presentation";
import type { RoleKey } from "./teamRoles";

export interface TeamRoleLabels {
  roles: Record<RoleKey, string>;
  /** Beside a measure the team has far less of than an average team. */
  lacking: string;
  physical: string;
  magic: string;
  true: string;
  /** What the lines are set against, and where the numbers come from. */
  note: string;
}

const LABELS: Record<BadgeLocale, TeamRoleLabels> = {
  en: {
    roles: { front: "Damage soaked", damage: "Damage", support: "Heal/shield", cc: "CC" },
    lacking: "low",
    physical: "Physical",
    magic: "Magic",
    true: "True",
    note: "vs an average team · champion averages",
  },
  "zh-TW": {
    roles: { front: "承傷", damage: "輸出", support: "治療護盾", cc: "控場" },
    lacking: "偏少",
    physical: "物理",
    magic: "魔法",
    true: "真實",
    note: "與一般隊伍相比・依英雄平均數據",
  },
  "zh-CN": {
    roles: { front: "承伤", damage: "输出", support: "治疗护盾", cc: "控制" },
    lacking: "偏少",
    physical: "物理",
    magic: "魔法",
    true: "真实",
    note: "与一般队伍相比・按英雄平均数据",
  },
  ja: {
    roles: { front: "被ダメージ", damage: "与ダメージ", support: "回復・シールド", cc: "CC" },
    lacking: "少なめ",
    physical: "物理",
    magic: "魔法",
    true: "確定",
    note: "平均的なチームと比較・チャンピオン平均",
  },
  ko: {
    roles: { front: "받은 피해", damage: "가한 피해", support: "회복·보호막", cc: "CC" },
    lacking: "부족",
    physical: "물리",
    magic: "마법",
    true: "고정",
    note: "평균 팀 대비 · 챔피언 평균",
  },
  es: {
    roles: { front: "Aguante", damage: "Daño", support: "Curas/escudos", cc: "Control" },
    lacking: "poco",
    physical: "Físico",
    magic: "Mágico",
    true: "Verdadero",
    note: "vs. un equipo medio · medias de campeón",
  },
  "pt-BR": {
    roles: { front: "Resistência", damage: "Dano", support: "Cura/escudo", cc: "Controle" },
    lacking: "pouco",
    physical: "Físico",
    magic: "Mágico",
    true: "Verdadeiro",
    note: "vs. um time médio · médias dos campeões",
  },
  de: {
    roles: { front: "Einstecken", damage: "Schaden", support: "Heilung/Schild", cc: "CC" },
    lacking: "wenig",
    physical: "Physisch",
    magic: "Magisch",
    true: "Absolut",
    note: "vs. ein Durchschnittsteam · Champion-Schnitt",
  },
  fr: {
    roles: { front: "Encaisse", damage: "Dégâts", support: "Soins/boucliers", cc: "Contrôle" },
    lacking: "faible",
    physical: "Physiques",
    magic: "Magiques",
    true: "Bruts",
    note: "vs une équipe moyenne · moyennes des champions",
  },
  ru: {
    roles: { front: "Принятый урон", damage: "Урон", support: "Лечение/щиты", cc: "Контроль" },
    lacking: "мало",
    physical: "Физ.",
    magic: "Маг.",
    true: "Чист.",
    note: "против средней команды · средние по чемпионам",
  },
  vi: {
    roles: { front: "Chống chịu", damage: "Sát thương", support: "Hồi máu/khiên", cc: "Khống chế" },
    lacking: "thiếu",
    physical: "Vật lý",
    magic: "Phép",
    true: "Chuẩn",
    note: "so với đội trung bình · trung bình của tướng",
  },
  tr: {
    roles: { front: "Dayanıklılık", damage: "Hasar", support: "İyileştirme/kalkan", cc: "KK" },
    lacking: "az",
    physical: "Fiziksel",
    magic: "Büyü",
    true: "Gerçek",
    note: "ortalama bir takıma göre · şampiyon ortalamaları",
  },
  pl: {
    roles: { front: "Przyjmowanie", damage: "Obrażenia", support: "Leczenie/tarcze", cc: "Kontrola" },
    lacking: "mało",
    physical: "Fizyczne",
    magic: "Magiczne",
    true: "Nieuchronne",
    note: "vs przeciętna drużyna · średnie bohaterów",
  },
};

export function localizedTeamRoles(locale: string): TeamRoleLabels {
  return LABELS[badgeLocale(locale)];
}
