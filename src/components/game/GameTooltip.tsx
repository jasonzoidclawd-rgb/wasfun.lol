import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import type { TooltipEntry, TooltipPart, TooltipRatio, TooltipValue } from "@/lib/game-tooltips/data";
import { baseStat, inlineIconUrl, parseTooltip, statIconUrl, type TooltipNode } from "@/lib/game-tooltips/markup";
import { tooltipNumber } from "@/lib/game-tooltips/number";
import { ratioText as formatRatio, hasUnknownScale } from "@/lib/game-tooltips/ratio";
import { treeText } from "@/lib/game-tooltips/tree";

/**
 * Riot's in-game tooltip with the ARAM: Mayhem numbers, the way the game
 * writes it: per-rank values ("100 / 145 / 190"), each stat ratio in its
 * colour with Riot's stat icon, and a muted "?" wherever the data cannot give
 * a fixed number (the game computes it live). Markup is mapped to styles,
 * never to HTML.
 */

// Riot's tooltip tags → a colour. Unlisted tags keep the surrounding colour.
const TAG_COLORS: Record<string, string> = {
  magicdamage: "#8fb2ff", scaleap: "#a8a2ff", physicaldamage: "#ff9b45", scalead: "#ff9b45", truedamage: "#f4f4f4",
  healing: "#5ed67a", scalehealth: "#5ed67a", shield: "#c8d3e0", scalearmor: "#f2c86b", scalemr: "#8fc7ff",
  speed: "#d6f3a4", attackspeed: "#f8b84e", scaleas: "#f8b84e", status: "#c5b2ff", keywordmajor: "#f0c200",
  keyword: "#f0c200", keywordstealth: "#c5b2ff", magicpen: "#c08bff", scalelethality: "#ff7a5c",
  lifesteal: "#ff6f6f", spellvamp: "#ff6f6f", scalemana: "#69b7ff", scalecrit: "#ff5c5c", onhit: "#e3a35b",
  attention: "#f0c200", gold: "#f0c200", passive: "#f0c200", active: "#f0c200", spellpassive: "#f0c200",
  spellactive: "#f0c200", recast: "#f0c200", evolve: "#f0c200", scalelevel: "#d9d2b7", cooldown: "#d9d2b7",
};
const MUTED = new Set(["rules", "flavortext", "postscriptleft", "postscriptright"]);
const BOLD = new Set(["passive", "active", "spellpassive", "spellactive", "recast", "evolve", "keywordmajor", "attention"]);

const num = tooltipNumber;

const ranked = (values: number[], locale: string, suffix = "") =>
  values.map((v) => num(v, locale, suffix === "%" ? 1 : 2) + suffix).join(" / ");

/** " + 0–72 (based on level)": what champion levels add on top of the rank ladder (Azir W). */
const levelAdded = (v: TooltipValue, locale: string, pct: string, byLevel: string) =>
  v.lva ? ` + ${num(v.lva[0], locale, pct ? 1 : 2)}${pct}–${num(v.lva[1], locale, pct ? 1 : 2)}${pct} ${byLevel}` : "";

export function useTooltipFormat() {
  const t = useTranslations("gameTooltip");
  const locale = useLocale();
  const statLabel = (key: string) => {
    if (key.startsWith("stacks") || key.startsWith("elapsed")) return t("perStack");
    const target = key.startsWith("target_");
    const stat = key.replace(/^target_/, "");
    const label = t.has(`stat.${stat}`) ? t(`stat.${stat}`) : stat;
    return target ? t("targets", { stat: label }) : label;
  };
  // `percent`: the value is itself a percent (its own `pct`, or Riot's "%" beside the slot)
  const ratioText = (r: TooltipRatio, percent: boolean) =>
    formatRatio(r, percent, {
      num: (value, max) => num(value, locale, max),
      statLabel,
      perHundred: (amount, stat) => t("perHundred", { amount, stat }),
      perHundredPoints: (amount, stat) => t("perHundredPoints", { amount, stat }),
    });
  const flatText = (v: TooltipValue): string => {
    const pct = v.pct ? "%" : "";
    return v.st
      ? `${v.st.map(([, x]) => num(x, locale, pct ? 1 : 2) + pct).join(" / ")} ${t("atLevels", { levels: v.st.map(([lv]) => lv).join(" / ") })}`
      : v.lv
        ? `${num(v.lv[0], locale, pct ? 1 : 2)}${pct}–${num(v.lv[1], locale, pct ? 1 : 2)}${pct} ${t("byLevel")}`
        : v.b
          ? ranked(v.b, locale, pct) + levelAdded(v, locale, pct, t("byLevel"))
          : "";
  };
  const valueText = (v: TooltipValue, percentSign = false): string => {
    if (v.gap || hasUnknownScale(v)) return "?";
    if (v.live) return t(`live.${v.live}`);
    if (v.split) return t("split", { melee: valueText(v.split[0], percentSign), ranged: valueText(v.split[1], percentSign) });
    if (v.x)
      return treeText(v.x, Boolean(v.pct), {
        num: (value, max) => num(value, locale, max),
        statLabel,
        ratioText,
        flatText,
      });
    const flat = flatText(v);
    const ratios = (v.r ?? []).map((r) => ratioText(r, Boolean(v.pct) || percentSign));
    if (!ratios.length) return flat;
    return flat && !(v.b?.length === 1 && v.b[0] === 0) ? `${flat} (${ratios.join(") (")})` : ratios.join(" ");
  };
  return { t, locale, valueText, ratioText, statLabel };
}

function Value({
  value,
  percentAfter = false,
  percentSign = false,
  brief = false,
}: {
  value: TooltipValue;
  /** Drop the muted "(based on level)" note: a patch diff prints it once, on the new value. */
  brief?: boolean;
  /** The text right after starts with "%": the flat number keeps one decimal. */
  percentAfter?: boolean;
  /** Riot's English template prints a "%" beside the slot: the value is a percent (ratio.ts). */
  percentSign?: boolean;
}) {
  const { t, locale, ratioText, valueText } = useTooltipFormat();
  if (value.was) {
    // A patch change inside Riot's sentence: the old value struck, then the new one lit. Melee and
    // ranged: the melee numbers carry the change (Riot's ranged ones are a fixed share of them).
    const { was, ...now } = value;
    const melee = now.split && was.split;
    return (
      <span data-patch-diff className="whitespace-normal">
        <del className="text-[var(--color-text-muted)] decoration-[var(--color-accent-god)]/70">
          <Value value={melee ? was.split![0] : was} percentAfter={percentAfter} percentSign={percentSign} brief />
        </del>
        <span aria-hidden="true" className="mx-1 text-[var(--color-neon-primary)]">
          →
        </span>
        <ins className="bg-[var(--color-neon-primary)]/15 px-0.5 text-[var(--color-text-primary)] no-underline">
          <Value value={melee ? now.split![0] : now} percentAfter={percentAfter} percentSign={percentSign} />
        </ins>
        {melee ? (
          <>
            {" "}
            <span className="text-[var(--color-text-muted)]">{t("melee")}</span> /{" "}
            <Value value={now.split![1]} percentAfter={percentAfter} percentSign={percentSign} brief />{" "}
            <span className="text-[var(--color-text-muted)]">{t("ranged")}</span>
          </>
        ) : null}
      </span>
    );
  }
  if (value.gap || hasUnknownScale(value))
    return (
      <span
        title={t("gap")}
        aria-label={t("gap")}
        className="mx-0.5 inline-flex h-[1.15em] min-w-[1.15em] items-center justify-center border border-dashed border-[var(--color-border-hover)] px-0.5 align-[-0.15em] font-display text-[.8em] font-bold leading-none text-[var(--color-text-muted)]"
      >
        ?
      </span>
    );
  if (value.live) return <span className="italic">{t(`live.${value.live}`)}</span>;
  // a formula whose inputs multiply each other: Riot's own product, as text
  if (value.x) return <span className="font-semibold">{valueText(value, percentSign)}</span>;
  if (value.split)
    return (
      <>
        <Value value={value.split[0]} percentAfter={percentAfter} percentSign={percentSign} /> <span className="text-[var(--color-text-muted)]">{t("melee")}</span> /{" "}
        <Value value={value.split[1]} percentAfter={percentAfter} percentSign={percentSign} /> <span className="text-[var(--color-text-muted)]">{t("ranged")}</span>
      </>
    );
  const pct = value.pct ? "%" : "";
  // `@Ratio*100@%`: the template's own "%" follows the number
  const max = value.pct || percentAfter ? 1 : 2;
  const flat = value.st ? (
    <>
      {value.st.map(([, x]) => num(x, locale, max) + pct).join(" / ")}{" "}
      <span className="text-[var(--color-text-muted)]">{t("atLevels", { levels: value.st.map(([lv]) => lv).join(" / ") })}</span>
    </>
  ) : value.lv ? (
    <>
      {num(value.lv[0], locale, max)}
      {pct}–{num(value.lv[1], locale, max)}
      {pct}
      {brief ? null : <> <span className="text-[var(--color-text-muted)]">{t("byLevel")}</span></>}
    </>
  ) : value.b && value.lva ? (
    <>
      {value.b.map((v) => num(v, locale, max) + pct).join(" / ")} + {num(value.lva[0], locale, max)}
      {pct}–{num(value.lva[1], locale, max)}
      {pct} <span className="text-[var(--color-text-muted)]">{t("byLevel")}</span>
    </>
  ) : value.b && !(value.b.length === 1 && value.b[0] === 0 && value.r?.length) ? (
    value.b.map((v) => num(v, locale, max) + pct).join(" / ")
  ) : null;
  return (
    <span className="font-semibold">
      {flat}
      {(value.r ?? []).map((r, i) => {
        const icon = statIconUrl(r.s);
        const color = TAG_COLORS[`scale${baseStat(r.s)}`] ?? TAG_COLORS[baseStat(r.s)];
        return (
          <span key={i} style={color ? { color } : undefined}>
            {flat || i ? " (" : "("}
            {icon && (
              // eslint-disable-next-line @next/next/no-img-element -- Riot's 16 px stat icon
              <img src={icon} alt="" width={14} height={14} loading="lazy" className="mr-0.5 inline h-[1em] w-[1em] align-[-0.15em]" />
            )}
            {ratioText(r, Boolean(value.pct) || percentSign)})
          </span>
        );
      })}
    </span>
  );
}

function Nodes({ nodes }: { nodes: TooltipNode[] }): ReactNode {
  return nodes.map((node, i) => {
    if (node.kind === "text") return node.text;
    if (node.kind === "br") return <br key={i} />;
    if (node.kind === "value") {
      const next = nodes[i + 1];
      return (
        <Value
          key={i}
          value={node.value}
          percentAfter={next?.kind === "text" && next.text.startsWith("%")}
          percentSign={Boolean(node.percentSign)}
        />
      );
    }
    if (node.kind === "icon") {
      const url = inlineIconUrl(node.name);
      // eslint-disable-next-line @next/next/no-img-element -- Riot's inline text icon
      return url ? <img key={i} src={url} alt="" width={14} height={14} loading="lazy" className="mx-0.5 inline h-[1em] w-[1em] align-[-0.15em]" /> : null;
    }
    const tag = node.tag.toLowerCase();
    const color = node.color ?? TAG_COLORS[tag];
    const className = [MUTED.has(tag) ? "text-[0.92em] italic text-[var(--color-text-muted)]" : "", BOLD.has(tag) ? "font-semibold" : ""]
      .filter(Boolean)
      .join(" ");
    return (
      <span key={i} className={className || undefined} style={color && !MUTED.has(tag) ? { color } : undefined}>
        <Nodes nodes={node.children} />
      </span>
    );
  });
}

export function TooltipText({ parts }: { parts: TooltipPart[] }) {
  return <Nodes nodes={parseTooltip(parts)} />;
}

/** The whole tooltip: text, the part below the line, and the per-rank list. */
export function GameTooltip({ entry, className }: { entry: TooltipEntry; className?: string }) {
  const { t, valueText } = useTooltipFormat();
  return (
    <div className={className}>
      <p data-game-text className="leading-[1.7]">
        <TooltipText parts={entry.text} />
      </p>
      {entry.below && entry.below.length > 0 && (
        <p className="mt-2 leading-[1.6]">
          <TooltipText parts={entry.below} />
        </p>
      )}
      {entry.levelUp && entry.levelUp.length > 0 && (
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[0.92em]">
          {entry.levelUp.map((row, i) => (
            <div key={i} className="contents">
              <dt className="text-[var(--color-text-muted)]">{row.label}</dt>
              <dd className="font-semibold">{valueText(row.value)}</dd>
            </div>
          ))}
        </dl>
      )}
      {entry.gaps ? <p className="mt-2 text-[12.5px] text-[var(--color-text-muted)]">{t("gapNote")}</p> : null}
    </div>
  );
}
