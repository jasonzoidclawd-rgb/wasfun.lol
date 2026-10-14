import { Fragment } from "react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { EntityFrame } from "@/components/entities/EntityFrame";
import type { BuildGroup, BuildItem, BuildPath } from "@/lib/champions/item-builds";
import { BUILD_FLOOR } from "@/lib/score/engine";

const GROUP_TITLE = { starting: "itemBuildsStarting", boots: "itemBuildsBoots", core: "itemBuildsCore", late: "itemBuildsLate" } as const;

/**
 * What players build on the champion: starting items, boots, core paths and
 * later items from the statistics provider, every item a framed tag with its
 * build-rate ring linking to its page. Core paths rank by win rate among
 * paths built in at least BUILD_FLOOR% of games (the /pick screen's rule).
 */
export async function ChampionItemBuilds({
  championName,
  groups,
  source,
}: {
  championName: string;
  groups: BuildGroup[];
  source: string;
}) {
  const t = await getTranslations("champion");
  const tb = await getTranslations("bc");

  const frame = (item: BuildItem, size: number) => {
    const art = (
      <EntityFrame
        src={item.icon}
        name={item.name}
        grade={item.grade}
        label={item.grade ? tb("buildRateGrade", { grade: item.grade }) : undefined}
        size={size}
      />
    );
    return item.ident ? (
      <Link href={`/items/${item.ident}`} className="block flex-none hover:opacity-80">
        {art}
      </Link>
    ) : (
      art
    );
  };

  const pathRow = (sep: string, p: BuildPath, i: number) => (
    <li key={i} className="grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-b border-[var(--color-border-row)] py-2">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          {p.items.map((item, j) => (
            <Fragment key={`${item.key}-${j}`}>
              {j > 0 && <span aria-hidden="true" className="font-display text-[15px] font-bold text-[var(--color-text-dim)]">{sep}</span>}
              {frame(item, 36)}
            </Fragment>
          ))}
          {p.mostBuilt && (
            <span className="ml-1 border border-[var(--color-border-hover)] px-1.5 py-0.5 font-display text-[11px] font-bold uppercase leading-none tracking-[.08em] text-[var(--color-text-secondary)]">
              {t("itemBuildsMostBuilt")}
            </span>
          )}
        </div>
        <div className="mt-1 truncate text-[12.5px] font-medium leading-[1.3] text-[var(--color-text-muted)]">
          {p.items.map((item) => item.name).join(` ${sep} `)}
        </div>
      </div>
      <div className="text-right">
        {p.wr !== null && (
          <div className="font-display text-[19px] font-extrabold leading-none tabular">
            {p.wr.toFixed(1)}
            <span className="text-xs text-[var(--color-text-muted)]">%</span>
          </div>
        )}
        <div className="mt-1 text-[12.5px] leading-none text-[var(--color-text-muted)] tabular">
          {t("itemBuildsPr", { pr: `${p.pr.toFixed(1)}%` })}
        </div>
      </div>
    </li>
  );

  const block = (g: BuildGroup) => (
    <div key={g.key} className="min-w-0">
      <div className="flex items-baseline justify-between border-b border-[var(--color-border-hover)] pb-[7px] font-display text-[11.5px] font-bold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]">
        <span className="text-[var(--color-text-primary)]">{t(GROUP_TITLE[g.key])}</span>
        <span>WR</span>
      </div>
      {/* a core path is an order; a starting set is bought together */}
      <ol>{g.paths.map((p, i) => pathRow(g.key === "core" ? "›" : "+", p, i))}</ol>
    </div>
  );

  const core = groups.find((g) => g.key === "core");
  const rest = groups.filter((g) => g.key !== "core");

  return (
    <section aria-labelledby="champion-item-builds" className="border-t border-[var(--color-border-default)] py-10">
      <h2 id="champion-item-builds" className="bc-h2">{t("itemBuildsTitle")}</h2>
      <p className="mt-2 max-w-[640px] text-[14.5px] leading-normal text-[var(--color-text-secondary)]">
        {t("itemBuildsLead", { champion: championName, floor: BUILD_FLOOR })}
      </p>
      {core && <div className="mt-5">{block(core)}</div>}
      {rest.length > 0 && <div className="mt-7 grid gap-x-8 gap-y-7 md:grid-cols-2">{rest.map(block)}</div>}
      <p className="mt-3 max-w-[80ch] text-[12.5px] leading-normal text-[var(--color-text-muted)]">
        {t("itemBuildsNote", { champion: championName, source })}
      </p>
    </section>
  );
}
