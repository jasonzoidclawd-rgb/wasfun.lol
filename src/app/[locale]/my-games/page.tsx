import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AugmentIcon } from "@/components/augments/AugmentIcon";
import { EntityFrame } from "@/components/entities/EntityFrame";
import { ShareCard, type ShareCardData } from "@/components/member/ShareCard";
import { Link } from "@/i18n/navigation";
import { readAugmentsFile, readChampionsFile, readItemsFile } from "@/lib/data/read-public-file";
import { requireActiveEntitlement } from "@/lib/entitlements/server";
import { formatDecimal } from "@/lib/i18n/format-decimal";
import { localizedName, type LocalizedNameRecord } from "@/lib/i18n/localized-name";
import { buildCommunityRecap } from "@/lib/member-games/community";
import { MAX_MEMBER_GAMES, readMemberGames } from "@/lib/member-games/read";
import { buildRecap, type RecapGame, type RecordLine } from "@/lib/member-games/recap";
import type { ChampionBandRow, RecordMeasure, RecordRow } from "@/lib/member-stats/build";
import { readView } from "@/lib/member-stats/read";
import { memberExtrasEnabled } from "@/lib/plans/flags";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { augmentStatsEnabled } from "@/lib/stats/kill-switch";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "myGames" });
  return { ...pageMetadata({ locale, path: "/my-games", title: t("metaTitle") }), robots: { index: false, follow: false } };
}

type CatalogRow = LocalizedNameRecord & { slug: string; icon?: string; rarity?: string };
type ItemRow = LocalizedNameRecord & { id: number; icon?: string };
type Entity = { name: string; icon?: string; rarity?: string };

const LIST_LIMIT = 30;
const TOP_CHAMPIONS = 8;
const TOP_AUGMENTS = 9;

// Written for a phone first: one number to a screen, type sized off the
// viewport width, and every row stacking before it spreads out on a desktop.
const CHAPTER = "border-t border-[var(--color-border-default)] py-[clamp(40px,9vw,112px)]";
const BIG = "font-display text-[clamp(64px,19vw,128px)] font-extrabold uppercase leading-[.88] tabular-nums text-[var(--color-neon-primary)]";
const MID = "font-display text-[clamp(34px,9vw,64px)] font-extrabold uppercase leading-[.95] tabular-nums";
const SAID = "bc-lead mt-4 max-w-[620px]";
const NOTE = "mt-3 text-[14px] text-[var(--color-text-muted)]";

/** One beat of the recap: a small heading, then the number it is about. */
function Chapter({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section className={CHAPTER} aria-labelledby={id}>
      <h2 id={id} className="bc-kicker">{title}</h2>
      {children}
    </section>
  );
}

/**
 * My games: a recap of the signed-in member's own games and the list behind
 * it, from the overlay install they linked to their account (member_games).
 * The member gate runs before any game is read, and the read is filtered to
 * that gate's own user. Off entirely (404) while the member-extras flag is off.
 */
export default async function MyGamesPage({ params }: { params: Promise<{ locale: string }> }) {
  if (!memberExtrasEnabled()) notFound();
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("myGames");
  const tStats = await getTranslations("memberStats");

  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const gate = configured ? await requireActiveEntitlement() : null;
  if (!gate?.ok) {
    return (
      <section className="mx-auto max-w-[640px] pb-[72px] pt-[clamp(32px,5vw,52px)]">
        <div className="bc-kicker">{t("kicker")}</div>
        <h1 className="bc-h1 mt-2.5">{t("title")}</h1>
        <p className="bc-lead mt-4">{gate?.reason === "lookup-failed" ? tStats("gateSlow") : tStats("lockedBody")}</p>
        <Link href="/account" className="mt-6 inline-block font-display text-[17px] font-bold uppercase text-[var(--color-neon-primary)]">
          {tStats("lockedCta")}
        </Link>
      </section>
    );
  }

  const [read, { champions }, { augments }, { items }] = await Promise.all([
    readMemberGames(gate.user.id),
    readChampionsFile<{ champions: CatalogRow[] }>(),
    readAugmentsFile<{ augments: CatalogRow[] }>(),
    readItemsFile<{ items: ItemRow[] }>(),
  ]);
  const recap = read ? buildRecap(read.games) : null;

  const header = (
    <>
      <div className="bc-kicker">{t("kicker")}</div>
      <h1 className="bc-h1 mt-2.5">{t("title")}</h1>
    </>
  );

  const count = (n: number) => n.toLocaleString(locale);
  const length = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
  const shareLabels = { title: t("shareTitle"), lead: t("shareLead"), share: t("shareButton"), save: t("shareSave"), alt: t("shareAlt") };
  const shareJump = (
    <a href="#share-card" className="bc-btn bc-btn-primary mt-6 w-full sm:w-auto">
      {t("shareJump")} ↓
    </a>
  );

  if (!read) {
    return (
      <section className="mx-auto max-w-[640px] pb-[72px] pt-[clamp(32px,5vw,52px)]">
        {header}
        <p className="bc-lead mt-4">{t("gap")}</p>
      </section>
    );
  }

  if (!recap) {
    // No game of the member's own yet: the same story about every collected
    // game, from the daily member-stats snapshots, and how to start their own.
    const [bands, recordRows] = await Promise.all([
      readView<ChampionBandRow>("member_champion_bands_daily"),
      readView<RecordRow>("member_match_records_daily"),
    ]);
    const named = champions.map((c) => ({ slug: c.slug, name: localizedName(c, locale), icon: c.icon }));
    const community = buildCommunityRecap(bands, recordRows, named);
    const recordValue = (measure: RecordMeasure, value: number) =>
      measure === "game_length" ? length(value) : count(Math.round(value));
    const best = community
      ? community.records.flatMap((board) => (board.entries[0] ? [{ measure: board.measure, entry: board.entries[0] }] : []))
      : [];
    const card: ShareCardData | null = community && {
      tag: t("comCardTag", { patch: community.patch }),
      hero: { value: count(community.playerGames), label: t("comValueLabel") },
      stats: best
        .filter((b) => b.measure !== "dpm" && b.measure !== "gold_pm")
        .slice(0, 4)
        .map((b) => ({ value: recordValue(b.measure, b.entry.value), label: tStats(`measure_${b.measure}`) })),
      champions: community.champions.slice(0, 3),
      cta: t("cardCta"),
      shareText: t("shareText"),
      fileName: "wasfun-mayhem-recap.png",
    };
    return (
      <div className="mx-auto max-w-[1100px] pb-[72px] pt-[clamp(24px,5vw,52px)]">
        {header}
        <div className="bc-card mt-6 p-5">
          <h2 className="bc-name">{t("emptyTitle")}</h2>
          <p className="mt-2 text-[15px] leading-normal text-[var(--color-text-secondary)]">{t("emptyBody")}</p>
          <Link href="/overlay" className="bc-btn bc-btn-primary mt-4 w-full sm:w-auto">
            {t("emptyCta")}
          </Link>
        </div>
        {!community || !card ? (
          <p className="bc-lead mt-8">{tStats("gap")}</p>
        ) : (
          <div className="mt-[clamp(28px,6vw,64px)]">
            <Chapter id="everyone" title={t("comTitle")}>
              <p className="bc-lead mt-6">{t("comLead", { patch: community.patch })}</p>
              <p className={BIG}>{count(community.playerGames)}</p>
              <p className={SAID}>{t("comValueLabel")}</p>
              <p className={NOTE}>{t("comNote")}</p>
              {shareJump}
            </Chapter>

            <Chapter id="champions" title={t("comChampTitle")}>
              <p className="bc-lead mt-6">{t("comChampLead")}</p>
              <p className={BIG}>{t("champValue", { n: count(community.championsSeen) })}</p>
              <ol className="mt-8 grid gap-x-10 gap-y-4 sm:grid-cols-2">
                {community.champions.map((c, i) => (
                  <li key={c.slug} className="bc-row flex items-center gap-4 pb-4">
                    <span className="w-7 font-display text-[22px] font-extrabold text-[var(--color-text-muted)]">{i + 1}</span>
                    <EntityFrame src={c.icon} name={c.name} grade={null} size={52} decorative />
                    <div className="bc-name min-w-0 flex-1">
                      <Link href={`/champions/${c.slug}`}>{c.name}</Link>
                    </div>
                    <span className="font-display text-[20px] font-bold tabular-nums">{t("games", { n: count(c.games) })}</span>
                  </li>
                ))}
              </ol>
            </Chapter>

            {best.length > 0 && (
              <Chapter id="records" title={t("comRecTitle")}>
                <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-3">
                  {best.map(({ measure, entry }) => (
                    <div key={measure}>
                      <dt className="bc-label">{tStats(`measure_${measure}`)}</dt>
                      <dd className={`${MID} mt-2`}>{recordValue(measure, entry.value)}</dd>
                      {entry.champion && <dd className="mt-1 text-[14px] text-[var(--color-text-secondary)]">{entry.champion.name}</dd>}
                    </div>
                  ))}
                </dl>
              </Chapter>
            )}

            <ShareCard data={card} labels={shareLabels} />
            <p className="mt-2 text-[14px] text-[var(--color-text-muted)]">{t("comSource")}</p>
          </div>
        )}
      </div>
    );
  }

  const championBySlug = new Map<string, Entity>(champions.map((c) => [c.slug, { name: localizedName(c, locale), icon: c.icon }]));
  const augmentBySlug = new Map<string, Entity>(augments.map((a) => [a.slug, { name: localizedName(a, locale), icon: a.icon, rarity: a.rarity }]));
  const itemById = new Map<string, Entity>(items.map((i) => [String(i.id), { name: localizedName(i, locale), icon: i.icon }]));
  const champion = (slug: string): Entity => championBySlug.get(slug) ?? { name: slug };

  const pct = (f: number) => `${formatDecimal(f * 100, 1, locale)}%`;
  const day = new Intl.DateTimeFormat(locale, { month: "numeric", day: "numeric", timeZone: "UTC" });

  const minutes = Math.round(recap.secondsPlayed / 60);
  const augmentStats = augmentStatsEnabled();
  const bestDamage = recap.records.damage;
  const listed = read.games.slice(0, LIST_LIMIT);

  const card: ShareCardData = {
    tag: t("cardTag", { patch: recap.patches[0] }),
    hero: { value: t("games", { n: count(recap.games) }), label: t("cardHeroLabel", { rate: pct(recap.winRate) }) },
    stats: [
      ...(recap.kda !== null ? [{ value: formatDecimal(recap.kda, 2, locale), label: "KDA" }] : []),
      ...(recap.multikills ? [{ value: count(recap.multikills.penta), label: t("penta") }] : []),
      ...(bestDamage ? [{ value: count(bestDamage.value), label: t("recDamage") }] : []),
      { value: count(recap.topDamageGames), label: t("cardTopDamage") },
      { value: count(recap.champions.length), label: t("champTitle") },
    ].slice(0, 4),
    champions: recap.champions.slice(0, 3).map((line) => champion(line.slug)),
    cta: t("cardCta"),
    shareText: t("shareText"),
    fileName: "wasfun-my-mayhem-recap.png",
  };

  const records: Array<[string, RecordLine | null, (n: number) => string]> = [
    [t("recKills"), recap.records.kills, count],
    [t("recDamage"), recap.records.damage, count],
    [t("recAssists"), recap.records.assists, count],
    [t("recLongest"), recap.records.longest, length],
    [t("recCrit"), recap.records.crit, count],
  ];

  const gameRow = (g: RecapGame) => {
    const c = champion(g.champion_slug);
    return (
      <li key={g.game_hash} className={`bc-row border-l-4 py-3 pl-3 ${g.won ? "border-l-[var(--color-wr-high)]" : "border-l-[var(--color-wr-low)]"}`}>
        <div className="flex items-center gap-3">
          <EntityFrame src={c.icon} name={c.name} grade={null} size={44} decorative />
          <div className="min-w-0 flex-1">
            <div className="bc-name truncate">
              <Link href={`/champions/${g.champion_slug}`}>{c.name}</Link>
            </div>
            <div className="mt-1 text-[13px] text-[var(--color-text-muted)]">
              <span className={g.won ? "text-[var(--color-wr-high)]" : "text-[var(--color-wr-low)]"}>{g.won ? t("win") : t("loss")}</span>
              {" · "}
              {length(g.duration_seconds)}
              {" · "}
              {g.patch}
              {g.collected_at && <>{" · "}{day.format(new Date(g.collected_at))}</>}
            </div>
          </div>
          <div className="text-right">
            <div className="font-display text-[22px] font-bold leading-none tabular-nums">
              {g.kills} / <span className="text-[var(--color-wr-low)]">{g.deaths}</span> / {g.assists}
            </div>
            <div className="mt-1 text-[13px] tabular-nums text-[var(--color-text-muted)]">
              {count(g.damage_to_champions)} {t("damageUnit")}
            </div>
          </div>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
          {augmentStats && g.augment_slugs.length > 0 && (
            <div className="flex gap-1.5">
              {g.augment_slugs.map((slug, i) => {
                const a = augmentBySlug.get(slug);
                return a ? (
                  <Link key={`${slug}-${i}`} href={`/augments/${slug}`}>
                    <AugmentIcon src={a.icon} name={a.name} rarity={a.rarity ?? "silver"} label="" size={30} />
                  </Link>
                ) : null;
              })}
            </div>
          )}
          {g.item_ids.length > 0 && (
            <div className="flex gap-1">
              {g.item_ids.map((id, i) => {
                const item = itemById.get(id);
                return item ? <EntityFrame key={`${id}-${i}`} src={item.icon} name={item.name} grade={null} size={28} /> : null;
              })}
            </div>
          )}
        </div>
      </li>
    );
  };

  return (
    <div className="mx-auto max-w-[1100px] pb-[72px] pt-[clamp(24px,5vw,52px)]">
      {header}
      <p className="bc-lead mt-4 max-w-[760px]">{t("lead")}</p>
      {shareJump}
      <p className="mt-3 text-[14px] text-[var(--color-text-muted)]">
        {t("patches", { patches: recap.patches.join(" · ") })}
        {read.truncated && <> {t("truncated", { n: count(MAX_MEMBER_GAMES) })}</>}
      </p>

      <div className="mt-[clamp(28px,6vw,64px)]">
        <Chapter id="open" title={t("openTitle")}>
          <div className="mt-6 grid items-end gap-x-12 gap-y-8 md:grid-cols-[1.3fr_1fr]">
            <div>
              <p className="bc-lead">{t("openLead")}</p>
              <p className={BIG}>{t("games", { n: count(recap.games) })}</p>
              <p className={SAID}>{t("openSub", { rate: pct(recap.winRate) })}</p>
            </div>
            <div>
              <p className={`${MID} text-[var(--color-wr-high)]`}>{t("wins", { n: count(recap.wins) })}</p>
              <p className={`${MID} mt-2 text-[var(--color-wr-low)]`}>{t("losses", { n: count(recap.losses) })}</p>
              <div className="mt-4 flex h-2 w-full max-w-[360px] bg-[var(--color-wr-low)]" aria-hidden="true">
                <span className="bg-[var(--color-wr-high)]" style={{ width: `${recap.winRate * 100}%` }} />
              </div>
            </div>
          </div>
        </Chapter>

        <Chapter id="kda" title={t("kdaTitle")}>
          <p className="bc-lead mt-6">{t("kdaLabel")}</p>
          <p className={BIG}>{recap.kda === null ? t("kdaNone") : t("kdaValue", { kda: formatDecimal(recap.kda, 2, locale) })}</p>
          <p className={`${MID} mt-4`}>
            {count(recap.kills)} <span className="text-[var(--color-text-muted)]">/</span>{" "}
            <span className="text-[var(--color-wr-low)]">{count(recap.deaths)}</span> <span className="text-[var(--color-text-muted)]">/</span>{" "}
            {count(recap.assists)}
          </p>
          {recap.killParticipation !== null && <p className={SAID}>{t("kp", { rate: pct(recap.killParticipation) })}</p>}
        </Chapter>

        {recap.multikills && (
          <Chapter id="multi" title={t("multiTitle")}>
            <dl className="mt-6 grid grid-cols-2 gap-x-10 gap-y-8 md:grid-cols-4">
              {(
                [
                  [t("double"), recap.multikills.double],
                  [t("triple"), recap.multikills.triple],
                  [t("quadra"), recap.multikills.quadra],
                  [t("penta"), recap.multikills.penta],
                ] as Array<[string, number]>
              ).map(([label, value]) => (
                <div key={label}>
                  <dd className={`${MID} text-[var(--color-neon-primary)]`}>{count(value)}</dd>
                  <dt className="bc-label mt-2">{label}</dt>
                </div>
              ))}
            </dl>
            {recap.multikills.penta === 0 && <p className={SAID}>{t("pentaNone")}</p>}
            {recap.multikills.games < recap.games && (
              <p className="mt-3 text-[14px] text-[var(--color-text-muted)]">{t("covered", { n: count(recap.multikills.games), total: count(recap.games) })}</p>
            )}
          </Chapter>
        )}

        <Chapter id="time" title={t("timeTitle")}>
          <p className="bc-lead mt-6">{t("timeLead")}</p>
          <p className={BIG}>{t("timeValue", { n: count(minutes) })}</p>
          <p className={SAID}>
            {t("timeSub", { hours: formatDecimal(recap.secondsPlayed / 3600, 1, locale), avg: formatDecimal(recap.secondsPlayed / 60 / recap.games, 1, locale) })}
          </p>
        </Chapter>

        <Chapter id="champions" title={t("champTitle")}>
          <p className="bc-lead mt-6">{t("champLead")}</p>
          <p className={BIG}>{t("champValue", { n: count(recap.champions.length) })}</p>
          <ol className="mt-8 grid gap-x-10 gap-y-4 sm:grid-cols-2">
            {recap.champions.slice(0, TOP_CHAMPIONS).map((line, i) => {
              const c = champion(line.slug);
              return (
                <li key={line.slug} className="bc-row flex items-center gap-4 pb-4">
                  <span className="w-7 font-display text-[22px] font-extrabold text-[var(--color-text-muted)]">{i + 1}</span>
                  <EntityFrame src={c.icon} name={c.name} grade={null} size={52} decorative />
                  <div className="flex-1">
                    <div className="bc-name">
                      <Link href={`/champions/${line.slug}`}>{c.name}</Link>
                    </div>
                    <div className="mt-1 text-[13px] tabular-nums text-[var(--color-text-muted)]">
                      {t("record", { wins: count(line.wins), losses: count(line.games - line.wins) })}
                      {" · "}
                      {line.kills} / {line.deaths} / {line.assists}
                    </div>
                  </div>
                  <span className="font-display text-[20px] font-bold tabular-nums">{t("games", { n: count(line.games) })}</span>
                </li>
              );
            })}
          </ol>
        </Chapter>

        <Chapter id="damage" title={t("dmgTitle")}>
          <p className="bc-lead mt-6">{t("dmgLead")}</p>
          <p className={BIG}>{count(recap.damage)}</p>
          {recap.damageShare !== null && <p className={SAID}>{t("dmgSub", { share: pct(recap.damageShare) })}</p>}
          <p className={SAID}>{t("dmgTop", { n: count(recap.topDamageGames), total: count(recap.games) })}</p>
          {bestDamage && <p className={SAID}>{t("dmgBest", { n: count(bestDamage.value), champion: champion(bestDamage.champion).name })}</p>}
        </Chapter>

        {recap.gold && (
          <Chapter id="gold" title={t("goldTitle")}>
            <p className="bc-lead mt-6">{t("goldLead")}</p>
            <p className={`${BIG} !text-[var(--color-rarity-gold)]`}>{count(recap.gold.value)}</p>
            <p className={SAID}>{t("goldSub", { avg: count(Math.round(recap.gold.value / recap.gold.games)) })}</p>
            {recap.gold.games < recap.games && (
              <p className="mt-3 text-[14px] text-[var(--color-text-muted)]">{t("covered", { n: count(recap.gold.games), total: count(recap.games) })}</p>
            )}
          </Chapter>
        )}

        <Chapter id="augments" title={t("augTitle")}>
          {!augmentStats ? (
            <p className="bc-lead mt-6">{tStats("augmentStatsOff")}</p>
          ) : (
            <>
              <p className="bc-lead mt-6">{t("augLead")}</p>
              <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {recap.augments.slice(0, TOP_AUGMENTS).map((line) => {
                  const a = augmentBySlug.get(line.slug);
                  return (
                    <li key={line.slug} className="bc-card flex items-center gap-3 p-3">
                      {a && <AugmentIcon src={a.icon} name={a.name} rarity={a.rarity ?? "silver"} label="" size={44} />}
                      <div className="min-w-0">
                        <div className="text-[15px] font-semibold leading-tight">
                          <Link href={`/augments/${line.slug}`}>{a?.name ?? line.slug}</Link>
                        </div>
                        <div className="mt-0.5 text-[13px] tabular-nums text-[var(--color-text-muted)]">{t("games", { n: count(line.games) })}</div>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {recap.picks && <p className={SAID}>{t("picksLine", { screens: count(recap.picks.screens), rerolled: count(recap.picks.rerolled) })}</p>}
            </>
          )}
        </Chapter>

        <Chapter id="records" title={t("recTitle")}>
          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-3">
            {records.map(([label, line, show]) =>
              line ? (
                <div key={label}>
                  <dt className="bc-label">{label}</dt>
                  <dd className={`${MID} mt-2`}>{show(line.value)}</dd>
                  <dd className="mt-1 text-[14px] text-[var(--color-text-secondary)]">{champion(line.champion).name}</dd>
                </div>
              ) : null,
            )}
          </dl>
        </Chapter>

        <ShareCard data={card} labels={shareLabels} />

        <section className={CHAPTER} aria-labelledby="collection">
          <h2 id="collection" className="bc-h2">{t("listTitle")}</h2>
          <p className="bc-lead mt-3 max-w-[760px]">{t("listLead")}</p>
          <ol className="mt-6">{listed.map(gameRow)}</ol>
          {read.games.length > listed.length && (
            <p className="mt-4 text-[14px] text-[var(--color-text-muted)]">{t("listMore", { shown: count(listed.length), total: count(read.games.length) })}</p>
          )}
          <p className="mt-6 text-[14px] text-[var(--color-text-muted)]">{t("source")}</p>
        </section>
      </div>
    </div>
  );
}
