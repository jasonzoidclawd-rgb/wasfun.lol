import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { requireActiveEntitlement } from "@/lib/entitlements/server";
import { readAugmentsFile, readChampionsFile } from "@/lib/data/read-public-file";
import { formatDecimal } from "@/lib/i18n/format-decimal";
import { localizedName, type LocalizedNameRecord } from "@/lib/i18n/localized-name";
import {
  MIN_AUGMENT_DEVICES,
  MIN_AUGMENT_SEEN,
  MIN_CHAMPION_GAMES,
  MIN_DAMAGE_HOLDERS,
  championBands,
  damageShares,
  offerRates,
  patchesWithData,
  pickPatch,
  recordBoards,
  type Band,
  type Named,
  type RecordMeasure,
} from "@/lib/member-stats/build";
import { readMemberStats } from "@/lib/member-stats/read";
import { memberExtrasEnabled } from "@/lib/plans/flags";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { augmentStatsEnabled } from "@/lib/stats/kill-switch";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "memberStats" });
  return { ...pageMetadata({ locale, path: "/member-stats", title: t("metaTitle") }), robots: { index: false, follow: false } };
}

type CatalogRow = LocalizedNameRecord & { slug: string; icon?: string };

/**
 * Member stats: aggregates of the games the overlay collected, for active
 * members only. The member gate runs before any statistic is read; a visitor
 * without an active entitlement gets the locked note and no numbers. Off
 * entirely (404) while the member-extras flag is off.
 */
export default async function MemberStatsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!memberExtrasEnabled()) notFound();
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("memberStats");

  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const gate = configured ? await requireActiveEntitlement() : null;
  if (!gate?.ok) {
    return (
      <section className="mx-auto max-w-[640px] pb-[72px] pt-[clamp(32px,5vw,52px)]">
        <div className="bc-kicker">{t("kicker")}</div>
        <h1 className="bc-h1 mt-2.5">{t("title")}</h1>
        <p className="bc-lead mt-4">{gate?.reason === "lookup-failed" ? t("gateSlow") : t("lockedBody")}</p>
        <Link href="/account" className="mt-6 inline-block font-display text-[17px] font-bold uppercase text-[var(--color-neon-primary)]">
          {t("lockedCta")}
        </Link>
      </section>
    );
  }

  const augmentStats = augmentStatsEnabled();
  const [rows, { champions }, { augments }] = await Promise.all([
    readMemberStats(augmentStats),
    readChampionsFile<{ champions: CatalogRow[] }>(),
    readAugmentsFile<{ augments: CatalogRow[] }>(),
  ]);
  const named = (list: CatalogRow[]): Named[] => list.map((r) => ({ slug: r.slug, name: localizedName(r, locale), icon: r.icon }));
  const champs = named(champions);
  const augs = named(augments);

  const requested = (await searchParams).patch;
  const patches = rows.bands ? patchesWithData(rows.bands) : [];
  const patch = pickPatch(patches, typeof requested === "string" ? requested : undefined);

  const whole = (n: number) => formatDecimal(n, 0, locale);
  const pct = (f: number) => `${formatDecimal(f * 100, 1, locale)}%`;
  const count = (n: number) => n.toLocaleString(locale);
  const length = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

  const bandCell = (b: Band) =>
    b ? (
      <span className="whitespace-nowrap tabular-nums">
        <span className="text-[var(--color-text-muted)]">{whole(b.values[0])}</span>
        {" · "}
        <strong className="text-[var(--color-text-primary)]">{whole(b.values[1])}</strong>
        {" · "}
        <span className="text-[var(--color-text-muted)]">{whole(b.values[2])}</span>
      </span>
    ) : (
      <span className="text-[var(--color-text-muted)]">{t("cellGap")}</span>
    );

  const gap = <p className="bc-lead mt-3">{t("gap")}</p>;
  const sectionClass = "mt-12";
  const tableClass = "mt-4 w-full border-collapse text-left text-[15px]";
  const thClass = "bc-label py-2 pr-4 align-bottom";
  const tdClass = "py-2 pr-4 align-top";

  const bands = patch && rows.bands ? championBands(rows.bands, patch, champs) : null;
  const offers = patch && rows.offers ? offerRates(rows.offers, patch, augs) : null;
  const damage = patch && rows.damage ? damageShares(rows.damage, patch, augs) : null;
  const records = patch && rows.records ? recordBoards(rows.records, patch, champs) : null;

  const recordValue = (measure: RecordMeasure, value: number) =>
    measure === "game_length" ? length(value) : measure === "kills" || measure === "game_kills" || measure === "damage" ? count(value) : whole(value);

  return (
    <div className="mx-auto max-w-[1100px] pb-[72px] pt-[clamp(32px,5vw,52px)]">
      <div className="bc-kicker">{t("kicker")}</div>
      <h1 className="bc-h1 mt-2.5">{t("title")}</h1>
      <p className="bc-lead mt-4 max-w-[760px]">{t("lead")}</p>

      {patches.length > 0 && (
        <nav aria-label={t("patchNav")} className="mt-6 flex flex-wrap gap-3">
          {patches.map((p) => (
            <Link
              key={p}
              href={{ pathname: "/member-stats", query: { patch: p } }}
              aria-current={p === patch ? "page" : undefined}
              className={`font-display text-[16px] font-bold uppercase ${p === patch ? "text-[var(--color-neon-primary)]" : "text-[var(--color-text-muted)]"}`}
            >
              {t("patch", { patch: p })}
            </Link>
          ))}
        </nav>
      )}

      <section className={sectionClass} aria-labelledby="bands">
        <h2 id="bands" className="bc-h2">{t("bandsTitle")}</h2>
        <p className="bc-lead mt-3 max-w-[760px]">{t("bandsLead", { min: MIN_CHAMPION_GAMES })}</p>
        {!bands ? gap : (
          <>
            <div className="overflow-x-auto">
              <table className={tableClass}>
                <thead>
                  <tr className="bc-row">
                    <th className={thClass}>{t("colChampion")}</th>
                    <th className={thClass}>{t("colGames")}</th>
                    <th className={thClass}>{t("colDpm")}<br />{t("bandLegend")}</th>
                    <th className={thClass}>{t("colTaken")}<br />{t("bandLegend")}</th>
                    <th className={thClass}>{t("colGold")}<br />{t("bandLegend")}</th>
                  </tr>
                </thead>
                <tbody>
                  {bands.rows.map((r) => (
                    <tr key={r.slug} className="bc-row">
                      <td className={`${tdClass} font-semibold`}>
                        <Link href={`/champions/${r.slug}`}>{r.name}</Link>
                      </td>
                      <td className={`${tdClass} tabular-nums`}>{t("games", { n: count(r.games) })}</td>
                      <td className={tdClass}>{bandCell(r.dpm)}</td>
                      <td className={tdClass}>{bandCell(r.taken)}</td>
                      <td className={tdClass}>{bandCell(r.gold)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-[14px] text-[var(--color-text-muted)]">
              {t("bandsTotal", { n: count(bands.games) })}
              {bands.hidden > 0 && <> {t("hidden", { n: count(bands.hidden), min: MIN_CHAMPION_GAMES })}</>}
            </p>
          </>
        )}
      </section>

      <section className={sectionClass} aria-labelledby="picks">
        <h2 id="picks" className="bc-h2">{t("picksTitle")}</h2>
        <p className="bc-lead mt-3 max-w-[760px]">{t("picksLead", { min: MIN_AUGMENT_SEEN, devices: MIN_AUGMENT_DEVICES })}</p>
        {!augmentStats ? <p className="bc-lead mt-3">{t("augmentStatsOff")}</p> : !offers ? gap : offers.rows.length === 0 ? (
          <p className="bc-lead mt-3">{t("picksEmpty")}</p>
        ) : (
          <>
            {offers.rounds.length > 0 && (
              <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-[15px]">
                {offers.rounds.map((r) => (
                  <li key={r.round}>
                    <span className="bc-label">{t("round", { round: r.round })}</span>{" "}
                    <strong className="tabular-nums">{pct(r.rate)}</strong>{" "}
                    <span className="text-[var(--color-text-muted)]">{t("seenCount", { n: count(r.seen) })}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="overflow-x-auto">
              <table className={tableClass}>
                <thead>
                  <tr className="bc-row">
                    <th className={thClass}>{t("colAugment")}</th>
                    <th className={thClass}>{t("colTake")}</th>
                    <th className={thClass}>{t("colRange")}</th>
                    <th className={thClass}>{t("colSeen")}</th>
                  </tr>
                </thead>
                <tbody>
                  {offers.rows.map((r) => (
                    <tr key={r.slug} className="bc-row">
                      <td className={`${tdClass} font-semibold`}>
                        <Link href={`/augments/${r.slug}`}>{r.name}</Link>
                      </td>
                      <td className={`${tdClass} tabular-nums`}><strong>{pct(r.rate)}</strong></td>
                      <td className={`${tdClass} tabular-nums text-[var(--color-text-muted)]`}>{pct(r.low)} – {pct(r.high)}</td>
                      <td className={`${tdClass} tabular-nums`}>{t("seenOf", { taken: count(r.taken), seen: count(r.seen) })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {offers.hidden > 0 && (
              <p className="mt-3 text-[14px] text-[var(--color-text-muted)]">{t("hiddenSeen", { n: count(offers.hidden), min: MIN_AUGMENT_SEEN, devices: MIN_AUGMENT_DEVICES })}</p>
            )}
          </>
        )}
      </section>

      <section className={sectionClass} aria-labelledby="damage">
        <h2 id="damage" className="bc-h2">{t("damageTitle")}</h2>
        <p className="bc-lead mt-3 max-w-[760px]">{t("damageLead")}</p>
        {!augmentStats ? <p className="bc-lead mt-3">{t("augmentStatsOff")}</p> : !damage ? gap : damage.rows.length === 0 ? (
          <p className="bc-lead mt-3">{t("damageEmpty", { min: MIN_DAMAGE_HOLDERS, n: count(damage.holders) })}</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className={tableClass}>
                <thead>
                  <tr className="bc-row">
                    <th className={thClass}>{t("colAugment")}</th>
                    <th className={thClass}>{t("colShare")}<br />{t("shareLegend")}</th>
                    <th className={thClass}>{t("colGames")}</th>
                  </tr>
                </thead>
                <tbody>
                  {damage.rows.map((r) => (
                    <tr key={r.slug} className="bc-row">
                      <td className={`${tdClass} font-semibold`}>
                        <Link href={`/augments/${r.slug}`}>{r.name}</Link>
                      </td>
                      <td className={`${tdClass} whitespace-nowrap tabular-nums`}>
                        <span className="text-[var(--color-text-muted)]">{pct(r.share[0])}</span>
                        {" · "}
                        <strong>{pct(r.share[1])}</strong>
                        {" · "}
                        <span className="text-[var(--color-text-muted)]">{pct(r.share[2])}</span>
                      </td>
                      <td className={`${tdClass} tabular-nums`}>{t("games", { n: count(r.holders) })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {damage.hidden > 0 && (
              <p className="mt-3 text-[14px] text-[var(--color-text-muted)]">{t("hidden", { n: count(damage.hidden), min: MIN_DAMAGE_HOLDERS })}</p>
            )}
          </>
        )}
      </section>

      <section className={sectionClass} aria-labelledby="records">
        <h2 id="records" className="bc-h2">{t("recordsTitle")}</h2>
        <p className="bc-lead mt-3 max-w-[760px]">{t("recordsLead")}</p>
        {!records ? gap : records.length === 0 ? <p className="bc-lead mt-3">{t("recordsEmpty")}</p> : (
          <div className="mt-4 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {records.map((board) => (
              <div key={board.measure}>
                <h3 className="bc-label">{t(`measure_${board.measure}`)}</h3>
                <ol className="mt-2">
                  {board.entries.map((e) => (
                    <li key={e.place} className="bc-row flex items-baseline justify-between gap-3 py-2 text-[15px]">
                      <span className="min-w-0">
                        <span className="tabular-nums text-[var(--color-text-muted)]">{e.place}.</span>{" "}
                        {e.champion ? <span className="font-semibold">{e.champion.name}</span> : null}
                        <span className="text-[var(--color-text-muted)]"> {t("gameLength", { length: length(e.durationSeconds) })}</span>
                      </span>
                      <strong className="tabular-nums">{recordValue(board.measure, e.value)}</strong>
                    </li>
                  ))}
                </ol>
                <p className="mt-2 text-[13px] text-[var(--color-text-muted)]">{t("outOf", { n: count(board.outOf) })}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      <p className="mt-12 max-w-[760px] text-[14px] text-[var(--color-text-muted)]">{t("source")}</p>
    </div>
  );
}
