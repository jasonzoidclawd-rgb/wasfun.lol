import { ClientMessages } from "@/components/i18n/ClientMessages";
/**
 * Damage Calculator Reference — ARAM Mayhem
 *
 * Formula sources:
 *   Physical damage pipeline — https://wiki.leagueoflegends.com/en-us/Damage
 *   Critical strike          — https://wiki.leagueoflegends.com/en-us/Critical_strike
 *   Armor penetration        — https://wiki.leagueoflegends.com/en-us/Armor_penetration
 *   Lethality                — https://wiki.leagueoflegends.com/en-us/Lethality (1:1 since v14.1)
 */
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { readFile } from "fs/promises";
import path from "path";
import type { Item, ChampionBaseStats, AbilityProfile } from "@/lib/types";
import { parseItemStats, computeDamageProfile, computeMagicDamageProfile } from "@/lib/data/itemStats";
import DamageCalculator, { type CalcChampion, type CalcItem } from "@/components/damage-sim/DamageCalculator";
import { itemGrade } from "@/lib/items/build-rate";
import { mayhemCatalog, type ItemsFile } from "@/lib/items/catalog";
import { localizedDescription, localizedName } from "@/lib/i18n/localized-name";
import { augmentStatsEnabled, stripAugmentStats } from "@/lib/stats/kill-switch";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { formatDecimal } from "@/lib/i18n/format-decimal";
import { itemTooltip } from "@/lib/game-tooltips/data";
import { itemStatLines as tooltipStatLines } from "@/lib/game-tooltips/markup";

// ─── Data loaders ─────────────────────────────────────────────────────────────

async function loadItems(): Promise<Item[]> {
  const f = path.join(process.cwd(), "public", "data", "items.json");
  // Mayhem items only: other modes' copies (77xxxx and so on) carry old stats.
  const { exclusive, items } = mayhemCatalog(JSON.parse(await readFile(f, "utf-8")) as ItemsFile);
  return [...exclusive, ...items];
}

async function loadAugments(): Promise<Augment[]> {
  const f = path.join(process.cwd(), "public", "data", "augments.json");
  const d = JSON.parse(await readFile(f, "utf-8"));
  const augments: Augment[] = d.augments ?? [];
  return augmentStatsEnabled() ? augments : augments.map((a) => stripAugmentStats(a));
}

interface RawChampion {
  slug: string;
  name: string;
  tier?: string | null;
  name_zh_TW?: string;
  name_zh_CN?: string;
  name_ja?: string;
  name_ko?: string;
  icon: string;
  baseStats?: ChampionBaseStats;
}

async function loadChampions(locale: string): Promise<CalcChampion[]> {
  const [champFile, abilFile] = await Promise.all([
    readFile(path.join(process.cwd(), "public", "data", "champions.json"), "utf-8"),
    readFile(path.join(process.cwd(), "public", "data", "abilities.json"), "utf-8"),
  ]);
  const champData = JSON.parse(champFile);
  const abilData = JSON.parse(abilFile);
  const profiles: Record<string, AbilityProfile> = abilData.profiles ?? {};

  return (champData.champions ?? [])
    .filter((c: RawChampion) => c.baseStats)
    .map((c: RawChampion) => {
      const profile = profiles[c.slug];
      return {
        slug: c.slug,
        name: localizedName(c, locale),
        searchName: c.name,
        icon: c.icon,
        tier: c.tier ?? null,
        attackType: profile?.attackType ?? "ranged",
        damageType: profile?.damageType ?? "physical",
        playstyle: profile?.playstyle ?? { damage: 3, durability: 3, crowdControl: 1, mobility: 1, utility: 1 },
        abilities: (profile?.abilities ?? []).map((a) => ({
          key: a.key,
          name: localizedName(a, locale),
          icon: a.icon,
          description: localizedDescription(a, locale),
        })),
        baseStats: c.baseStats!,
      };
    });
}

// ─── Types ────────────────────────────────────────────────────────────────────

interface Augment {
  slug: string;
  name: string;
  name_zh_TW?: string;
  name_zh_CN?: string;
  name_ja?: string;
  name_ko?: string;
  description_zh_TW?: string | null;
  description_zh_CN?: string | null;
  description_ja?: string | null;
  description_ko?: string | null;
  rarity: "prismatic" | "gold" | "silver";
  icon?: string;
  set?: string;
}

// ─── Stat parsing helpers ─────────────────────────────────────────────────────

function descriptionStatLines(description: string): string[] {
  const split = description
    .replace(/([a-z])([A-Z][a-z])/g, "$1\n$2")
    .replace(/(\d)([A-Z][a-z])/g, "$1\n$2");
  const lines = split.split("\n").map((s) => s.trim()).filter(Boolean);
  const statLines: string[] = [];
  for (const line of lines) {
    if (/^\d/.test(line)) {
      const parts = line
        .split(/(?<=\S) (?=\d+(?:\.\d+)?%?\s+[A-Z])/)
        .map((p) => p.trim())
        .filter(Boolean);
      statLines.push(...parts);
    } else break;
  }
  return statLines;
}

/**
 * Stat lines for an item. Mayhem-exclusive rows (Stormrazor, Heartsteel…) carry
 * no id and keep their stats as one "50 Attack Damage, 20% Attack Speed" string;
 * their description is prose, so reading it dropped all seven from the tables.
 */
function itemStatLines(item: Item): string[] {
  if (item.slug && typeof item.stats === "string") return item.stats.split(/,\s*/).filter(Boolean);
  // Riot's Mayhem tooltip first: the one-line description loses a stat that
  // runs into the active's text ("18 Lethality Active - …").
  const tooltip = itemTooltip(item.id, "en")?.stats;
  const fromTooltip = tooltip ? tooltipStatLines(tooltip) : null;
  if (fromTooltip?.length) return fromTooltip;
  const id = item.id ?? 0;
  const isModified = id >= 200_000 && id < 900_000;
  return !isModified && item.wikiStats?.length ? item.wikiStats : descriptionStatLines(item.description ?? "");
}

const TARGET_ARMOR = 100;
const TARGET_MR = 50;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "damageSim" });
  const route = "/damage-sim";
  const title = t("title");
  const description = t("subtitle", { armor: TARGET_ARMOR, mr: TARGET_MR });
  return pageMetadata({ locale, path: route, title, description });
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default async function DamageSimPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("damageSim");

  const [allItems, augments, calcChampions] = await Promise.all([
    loadItems(),
    loadAugments(),
    loadChampions(locale),
  ]);
  const augmentBySlug = new Map(augments.map((augment) => [augment.slug, augment]));
  const augmentName = (slug: string, fallback: string): string => {
    const augment = augmentBySlug.get(slug);
    return augment ? localizedName(augment, locale) : fallback;
  };

  // ── Item damage table ──────────────────────────────────────────────────────

  type Row = {
    item: Item;
    ad: number;
    critChancePct: number;
    critDamagePct: number;
    lethality: number;
    armorPenPct: number;
    effectiveAD: number;
    critAutoHit: number;
    expectedMult: number;
  };

  const rows: Row[] = [];

  for (const item of allItems) {
    const statsSource = itemStatLines(item);

    const parsed = parseItemStats(statsSource);
    if (!parsed.attackDamage || parsed.attackDamage < 30) continue;

    const profile = computeDamageProfile(parsed, TARGET_ARMOR);

    rows.push({
      item,
      ad: parsed.attackDamage,
      critChancePct: (parsed.critChance ?? 0) * 100,
      critDamagePct: (parsed.critDamage ?? 0) * 100,
      lethality: parsed.lethality ?? 0,
      armorPenPct: (parsed.armorPenPct ?? 0) * 100,
      effectiveAD: profile.effectiveAD,
      critAutoHit: profile.critAutoHit,
      expectedMult: profile.critExpectedMultiplier,
    });
  }

  rows.sort((a, b) => b.effectiveAD - a.effectiveAD || b.expectedMult - a.expectedMult);

  const seen = new Set<string>();
  const deduped = rows.filter((r) => {
    if (seen.has(r.item.name)) return false;
    seen.add(r.item.name);
    return true;
  });

  // ── AP item magic damage table ─────────────────────────────────────────────

  type APRow = {
    item: Item;
    ap: number;
    magicPenPct: number;
    magicPenFlat: number;
    effectiveMR: number;
    magicMultiplier: number;
  };

  const apRows: APRow[] = [];

  for (const item of allItems) {
    const statsSource = itemStatLines(item);

    const parsed = parseItemStats(statsSource);
    if (!parsed.abilityPower || parsed.abilityPower < 30) continue;

    const profile = computeMagicDamageProfile(parsed, TARGET_MR);

    apRows.push({
      item,
      ap: parsed.abilityPower,
      magicPenPct: (parsed.magicPenPct ?? 0) * 100,
      magicPenFlat: parsed.magicPenFlat ?? 0,
      effectiveMR: profile.effectiveMR,
      magicMultiplier: profile.magicMultiplier,
    });
  }

  apRows.sort((a, b) => b.ap * b.magicMultiplier - a.ap * a.magicMultiplier);

  const apSeen = new Set<string>();
  const apDeduped = apRows.filter((r) => {
    if (apSeen.has(r.item.name)) return false;
    apSeen.add(r.item.name);
    return true;
  });

  // ── Pre-parse item stats for calculator ───────────────────────────────────

  const calcItems: CalcItem[] = [];
  const calcSeen = new Set<string>();
  let exclusiveId = 0;
  for (const item of allItems) {
    // exclusives have no Riot id: the calculator keys them by a negative one
    const id = item.slug && item.id == null ? --exclusiveId : (item.id ?? 0);
    if (id === 0) continue;
    if (calcSeen.has(item.name)) continue;
    calcSeen.add(item.name);

    const statsSource = itemStatLines(item);
    const parsed = parseItemStats(statsSource);

    // Only include items that give meaningful combat stats
    if (
      (parsed.attackDamage ?? 0) > 0 ||
      (parsed.abilityPower ?? 0) > 0 ||
      (parsed.critChance ?? 0) > 0 ||
      (parsed.lethality ?? 0) > 0 ||
      (parsed.attackSpeed ?? 0) > 0 ||
      (parsed.magicPenFlat ?? 0) > 0 ||
      (parsed.armorPenPct ?? 0) > 0 ||
      (parsed.lifeSteal ?? 0) > 0 ||
      (parsed.omnivamp ?? 0) > 0
    ) {
      calcItems.push({
        id,
        name: localizedName(item, locale),
        searchName: item.name,
        icon: item.icon,
        grade: itemGrade(item.name),
        stats: parsed,
      });
    }
  }
  calcItems.sort((a, b) => a.name.localeCompare(b.name));

  return (
    <ClientMessages><div className="py-8 max-w-5xl space-y-10">

      {/* ─── Header ─── */}
      <div>
        <h1 className="text-3xl font-bold">{t("title")}</h1>
        <p className="text-sm text-[var(--color-text-muted)] mt-1">
          {t("subtitle", { armor: TARGET_ARMOR, mr: TARGET_MR })}
        </p>
      </div>

      {/* ─── Interactive Calculator ─── */}
      <section>
        <SectionHeading>{t("buildCalculator")}</SectionHeading>
        <DamageCalculator champions={calcChampions} items={calcItems} />
      </section>

      {/* ─── Formula Reference ─── */}
      <section>
        <SectionHeading>{t("formulaReference")}</SectionHeading>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

          <FormulaCard title={t("physicalDamagePipeline")} source="wiki.leagueoflegends.com/en-us/Damage">
            <FormulaLine label={t("preMitigation")} formula={t("fxPhysicalPreMitigation")} />
            <FormulaLine label={t("armorMitigation")} formula={t("fxArmorMitigation")} />
            <FormulaLine label={t("effectiveArmor")} formula={t("fxEffectiveArmor")} note={t("noteMin0")} />
          </FormulaCard>

          <FormulaCard title={t("magicDamagePipeline")} source="wiki.leagueoflegends.com/en-us/Damage">
            <FormulaLine label={t("preMitigation")} formula={t("fxMagicPreMitigation")} note={t("noteRatioVaries")} />
            <FormulaLine label={t("mrMitigation")} formula={t("fxMrMitigation")} />
            <FormulaLine label={t("effectiveMr")} formula={t("fxEffectiveMr")} note={t("noteMin0")} />
          </FormulaCard>

          <FormulaCard title={t("criticalStrike")} source="wiki.leagueoflegends.com/en-us/Critical_strike">
            <FormulaLine label={t("autoAttackCrit")} formula={t("fxAutoCrit")} note={t("noteBase200")} />
            <FormulaLine label={t("abilityCrit")} formula={t("fxAbilityCrit")} note={t("noteJeweled")} />
            <FormulaLine label={t("bonusCritStacking")} formula={t("noteCritAdditive")} />
            <FormulaLine label={t("averageAutoDamage")} formula={t("fxAverageAuto")} />
            <FormulaLine label={t("critChanceCap")} formula="100%" />
          </FormulaCard>

          <FormulaCard title={t("damageAmplification")} source="wiki.leagueoflegends.com/en-us/Damage">
            <FormulaLine label={t("stackingRule")} formula={t("stackingRuleFormula")} />
            <FormulaLine label={t("formula")} formula={t("fxAmpTotal")} />
            <FormulaLine label={t("example")} formula="20% + 20% = 1.20 × 1.20 = 1.44×" note={t("noteNot140")} />
            <div className="mt-1 space-y-1 text-xs text-[var(--color-text-muted)]">
              <p><span className="text-amber-300">{augmentName("giant-slayer", "Giant Slayer")}</span> — {t("giantSlayerAmp")}</p>
              <p><span className="text-amber-300">{augmentName("infernal-might", "Infernal Might")}</span> — {t("infernalMightAmp")}</p>
            </div>
          </FormulaCard>

          <FormulaCard title={t("armorPenetrationOrder")} source="wiki.leagueoflegends.com/en-us/Armor_penetration">
            <PenOrderList items={[
              ["1", t("flatArmorReduction"), t("flatArmorReductionNote")],
              ["2", t("percentArmorReduction"), t("percentArmorReductionNote")],
              ["3", t("percentArmorPenetration"), t("percentArmorPenetrationNote")],
              ["4", t("lethalityFlatPen"), t("lethalityFlatPenNote")],
            ]} />
          </FormulaCard>

          <FormulaCard title={t("magicPenetrationOrder")} source="wiki.leagueoflegends.com/en-us/Magic_penetration">
            <PenOrderList items={[
              ["1", t("flatMrReduction"), t("flatMrReductionNote")],
              ["2", t("percentMrReduction"), t("percentMrReductionNote")],
              ["3", t("percentMagicPenetration"), t("percentMagicPenetrationNote")],
              ["4", t("flatMagicPenetration"), t("flatMagicPenetrationNote")],
            ]} />
            <p className="text-[10px] text-[var(--color-text-muted)] mt-2 border-t border-[var(--color-border-default)] pt-2">
              <span className="text-[var(--color-text-secondary)]">{t("healing")}:</span>{" "}
              {t("healingNote")}
            </p>
          </FormulaCard>

          <FormulaCard title={t("damageTypes")} source="wiki.leagueoflegends.com/en-us/Damage">
            <div className="space-y-1.5 text-sm text-[var(--color-text-secondary)]">
              <p><span className="text-red-300 font-medium">{t("physical")}</span> — {t("physicalDamageTypeNote")}</p>
              <p><span className="text-blue-300 font-medium">{t("magic")}</span> — {t("magicDamageTypeNote")}</p>
              <p><span className="text-white/80 font-medium">{t("trueDamage")}</span> — {t("trueDamageTypeNote")}</p>
              <p><span className="text-purple-300 font-medium">{t("rawDamage")}</span> — {t("rawDamageTypeNote")}</p>
            </div>
          </FormulaCard>

          <FormulaCard title={t("specialInteractions")} source="wiki.leagueoflegends.com/en-us/Damage">
            <div className="space-y-2 text-sm text-[var(--color-text-secondary)]">
              <p><span className="text-amber-300 font-medium">{augmentName("jeweled-gauntlet", "Jeweled Gauntlet")} / {augmentName("vulnerability", "Vulnerability")}</span> — {t("jeweledInteractionNote")}</p>
              <p><span className="text-amber-300 font-medium">{t("trueDamage")}</span> — {t("trueDamageInteractionNote")}</p>
              <p><span className="text-amber-300 font-medium">{augmentName("giant-slayer", "Giant Slayer")}</span> — {t("giantSlayerInteractionNote")}</p>
            </div>
          </FormulaCard>

        </div>
      </section>


      {/* ─── Item Damage Table ─── */}
      <section>
        <SectionHeading>{t("adTableTitle", { armor: TARGET_ARMOR })}</SectionHeading>
        <p className="text-xs text-[var(--color-text-muted)] mb-3">{t("adTableLegend")}</p>
        <div className="overflow-x-auto rounded-xl border border-[var(--color-border-default)]">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--color-border-default)] bg-[var(--color-bg-card)]/80">
                {(["colItem", "itemStatAD", "colCritChance", "colBonusCrit", "itemStatLethality", "colArmorPen", "colEffAd", "colCritHit", "colAvgMult"] as const).map((key, i, keys) => (
                  <th
                    key={key}
                    className={`px-3 py-3 text-[10px] uppercase tracking-widest text-[var(--color-text-muted)] font-semibold ${i === 0 ? "text-left pl-4" : "text-right"} ${i === keys.length - 1 ? "pr-4" : ""}`}
                  >
                    {t(key)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {deduped.map((row, i) => (
                <tr
                  key={row.item.id ?? row.item.slug}
                  className={`border-b border-[var(--color-border-default)] hover:bg-[var(--color-bg-card)]/40 transition-colors ${i % 2 === 0 ? "" : "bg-[var(--color-bg-card)]/20"}`}
                >
                  <td className="px-4 py-2.5 font-medium text-[var(--color-text-primary)]">{localizedName(row.item, locale)}</td>
                  <Num>{row.ad}</Num>
                  <Num>{row.critChancePct > 0 ? `${formatDecimal(row.critChancePct, 0, locale)}%` : "—"}</Num>
                  <Num>{row.critDamagePct > 0 ? `+${formatDecimal(row.critDamagePct, 0, locale)}%` : "—"}</Num>
                  <Num>{row.lethality > 0 ? row.lethality : "—"}</Num>
                  <Num>{row.armorPenPct > 0 ? `${formatDecimal(row.armorPenPct, 0, locale)}%` : "—"}</Num>
                  <Num className="font-semibold text-[var(--color-text-primary)]">{formatDecimal(row.effectiveAD, 1, locale)}</Num>
                  <Num className="text-amber-400">{row.critAutoHit > 0 ? formatDecimal(row.critAutoHit, 1, locale) : "—"}</Num>
                  <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-[var(--color-neon-primary)]">
                    {formatDecimal(row.expectedMult, 2, locale)}×
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-[var(--color-text-muted)] mt-3">
          {t("adTableFootnote", { count: deduped.length })}
        </p>
      </section>

      {/* ─── AP Item Table ─── */}
      <section>
        <SectionHeading>{t("apTableTitle", { mr: TARGET_MR })}</SectionHeading>
        <p className="text-xs text-[var(--color-text-muted)] mb-3">{t("apTableLegend")}</p>
        <div className="overflow-x-auto rounded-xl border border-[var(--color-border-default)]">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--color-border-default)] bg-[var(--color-bg-card)]/80">
                {(["colItem", "itemStatAP", "colMagicPen", "colFlatPen", "colEffMr", "colMagicMult", "colEffAp"] as const).map((key, i, keys) => (
                  <th
                    key={key}
                    className={`px-3 py-3 text-[10px] uppercase tracking-widest text-[var(--color-text-muted)] font-semibold ${i === 0 ? "text-left pl-4" : "text-right"} ${i === keys.length - 1 ? "pr-4" : ""}`}
                  >
                    {t(key)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {apDeduped.map((row, i) => (
                <tr
                  key={row.item.id ?? row.item.slug}
                  className={`border-b border-[var(--color-border-default)] hover:bg-[var(--color-bg-card)]/40 transition-colors ${i % 2 === 0 ? "" : "bg-[var(--color-bg-card)]/20"}`}
                >
                  <td className="px-4 py-2.5 font-medium text-[var(--color-text-primary)]">{localizedName(row.item, locale)}</td>
                  <Num>{row.ap}</Num>
                  <Num>{row.magicPenPct > 0 ? `${formatDecimal(row.magicPenPct, 0, locale)}%` : "—"}</Num>
                  <Num>{row.magicPenFlat > 0 ? row.magicPenFlat : "—"}</Num>
                  <Num>{formatDecimal(row.effectiveMR, 1, locale)}</Num>
                  <Num className="font-semibold text-[var(--color-text-primary)]">{formatDecimal(row.magicMultiplier * 100, 1, locale)}%</Num>
                  <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-blue-300">
                    {formatDecimal(row.ap * row.magicMultiplier, 1, locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-[var(--color-text-muted)] mt-3">
          {t("apTableFootnote", { count: apDeduped.length })}
        </p>
      </section>

    </div></ClientMessages>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-xs font-bold uppercase tracking-widest text-[var(--color-text-muted)] mb-4">
      {children}
    </h2>
  );
}

function FormulaCard({
  title,
  source,
  children,
}: {
  title: string;
  source: string;
  children: React.ReactNode;
}) {
  return (
    <div className="p-4 rounded-xl border border-[var(--color-border-default)] bg-[var(--color-bg-card)]/40">
      <div className="flex items-start justify-between gap-2 mb-3">
        <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">{title}</h3>
        <span className="text-[10px] text-[var(--color-text-muted)] shrink-0 mt-0.5">
          ↗ {source}
        </span>
      </div>
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}

function FormulaLine({
  label,
  formula,
  note,
}: {
  label: string;
  formula: string;
  note?: string;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">{label}</span>
      <div className="flex items-baseline gap-2 flex-wrap">
        <code className="text-xs font-mono text-[var(--color-neon-primary)] bg-[var(--color-bg-card)] px-1.5 py-0.5 rounded">
          {formula}
        </code>
        {note && <span className="text-[10px] text-[var(--color-text-muted)]">{note}</span>}
      </div>
    </div>
  );
}

function PenOrderList({ items }: { items: [string, string, string][] }) {
  return (
    <ol className="space-y-1 text-sm text-[var(--color-text-secondary)] list-none">
      {items.map(([n, label, note]) => (
        <li key={n} className="flex gap-2">
          <span className="text-[var(--color-neon-primary)] font-mono text-xs w-4 shrink-0 mt-0.5">{n}.</span>
          <span>
            <span className="font-medium text-[var(--color-text-primary)]">{label}</span>
            <span className="text-[var(--color-text-muted)] ml-2 text-xs">— {note}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function Num({
  children,
  className = "text-[var(--color-text-secondary)]",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <td className={`px-3 py-2.5 text-right tabular-nums ${className}`}>{children}</td>
  );
}
