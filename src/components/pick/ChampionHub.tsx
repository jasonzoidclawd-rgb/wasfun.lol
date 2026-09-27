import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { AugmentIcon } from "@/components/augments/AugmentIcon";
import { LetterChip } from "@/components/grades/LetterChip";
import type { Rarity } from "@/lib/score/engine";
import type { PickCard, PickPayload } from "@/lib/score/pick-payload";

const RARITIES: Rarity[] = ["prismatic", "gold", "silver"];
const OVERVIEW_LIMIT = 6;

function Art({ src, size = 32 }: { src: string | null; size?: number }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- build-time local asset, fixed size
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      className="shrink-0 border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)]"
      loading="lazy"
    />
  ) : (
    <span
      className="shrink-0 border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)]"
      style={{ width: size, height: size }}
      aria-hidden="true"
    />
  );
}

function signedWhole(x: number): string {
  const r = Math.round(x);
  return r === 0 ? "0" : `${r > 0 ? "+" : "−"}${Math.abs(r)}`;
}

/**
 * Champion Overview decision surface (Broadcast): dense related-augment rows,
 * a compact pre-game plan, boots and build context. It intentionally keeps the
 * Pick payload's public statistical semantics unchanged while converging the
 * page on the standalone prototype's square, restrained purple UI.
 */
export async function ChampionHub({ payload }: { payload: PickPayload }) {
  const t = await getTranslations("hub");
  const tp = await getTranslations("pick");
  const tn = await getTranslations("nav");
  const champion = payload.champion.name;
  const rate = (c: PickCard) =>
    c.pick !== null
      ? tp("cardLine", { win: c.winRate.toFixed(1), pick: c.pick.toFixed(1), champion })
      : tp("cardLineUnlisted", { win: c.winRate.toFixed(1), champion });
  const label = (c: PickCard) =>
    c.outlined ? tp("gradeLabelThin", { letter: c.letter }) : tp("gradeLabel", { letter: c.letter });

  const plan = RARITIES.map((r) => {
    const set = [...payload.rarities[r]].sort((a, b) => a.order - b.order);
    const top = set[0];
    const picks =
      top && (top.letter === "S" || top.letter === "A")
        ? set.filter((c) => c.letter === top.letter && c.plan).slice(0, 4)
        : [];
    return { r, letter: top?.letter, picks };
  });
  const boots = payload.boots[0];
  const builds = payload.builds;
  const core = builds.length ? [builds[0], ...(builds[1]?.closeCallWithAbove ? [builds[1]] : [])] : [];

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
      <section aria-labelledby="hub-augments" className="bc-card min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--color-border-default)] px-4 py-4 sm:px-5">
          <div>
            <div className="bc-label">{t("takeOnSight")}</div>
            <h2 id="hub-augments" className="bc-h2 mt-1.5">
              {t("augmentsHeading")}
            </h2>
          </div>
          <Link href="/augments" className="bc-link flex min-h-11 items-center">
            {tn("augments")} →
          </Link>
        </div>

        {RARITIES.map((r, rarityIndex) => {
          const rows = [...payload.rarities[r]]
            .sort((a, b) => a.order - b.order)
            .slice(0, OVERVIEW_LIMIT);
          const rarityLabel = tp(`rarity_${r}`);

          return (
            <div
              key={r}
              className={rarityIndex > 0 ? "border-t border-[var(--color-border-default)]" : undefined}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-3 px-4 pb-2 pt-4 sm:px-5">
                <h3 className="font-display text-xl font-extrabold uppercase leading-none tracking-[.04em] text-[var(--color-text-primary)]">
                  {rarityLabel}
                </h3>
                <span className="font-display text-xs font-bold uppercase tracking-[.08em] text-[var(--color-text-muted)]">
                  {t("liftColumn", { rarity: rarityLabel })} ↓
                </span>
              </div>
              <p className="px-4 pb-3 text-xs leading-relaxed text-[var(--color-text-muted)] sm:px-5">
                {t("augmentsLead", { rarity: rarityLabel, champion })}
              </p>
              <ol className="border-t border-[var(--color-border-row)]">
                {rows.map((c) => (
                  <li
                    key={c.id}
                    className="bc-row bc-row-hover grid min-h-[64px] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 sm:grid-cols-[minmax(0,1fr)_72px_44px] sm:px-5"
                  >
                    <Link
                      href={`/augments/${c.slug}`}
                      className="group flex min-w-0 items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-neon-primary)]"
                    >
                      <AugmentIcon
                        src={c.icon}
                        name={c.name}
                        rarity={r}
                        label={rarityLabel}
                        size={42}
                      />
                      <span className="min-w-0">
                        <span className="bc-name block truncate text-[16px] group-hover:text-[var(--color-neon-primary)]">
                          {c.name}
                        </span>
                        <span className="mt-1 block truncate text-xs text-[var(--color-text-secondary)]">
                          {rate(c)}
                        </span>
                      </span>
                    </Link>
                    <span
                      className="hidden text-right font-display text-sm font-bold tabular-nums text-[var(--color-text-secondary)] sm:block"
                      title={t("liftColumn", { rarity: rarityLabel })}
                    >
                      {signedWhole(c.m)}
                    </span>
                    <LetterChip letter={c.letter} thin={c.outlined} label={label(c)} />
                  </li>
                ))}
              </ol>
            </div>
          );
        })}
        <p className="border-t border-[var(--color-border-default)] px-4 py-3 text-[11px] leading-relaxed text-[var(--color-text-muted)] sm:px-5">
          {tp("legendThin")}
        </p>
      </section>

      <aside className="space-y-5 xl:sticky xl:top-[92px]">
        <section aria-labelledby="hub-plan" className="bc-card">
          <div className="border-b border-[var(--color-border-default)] px-4 py-4">
            <div className="bc-label">{tn("plan")}</div>
            <h2 id="hub-plan" className="mt-1.5 font-display text-[30px] font-extrabold uppercase leading-none text-[var(--color-text-primary)]">
              {t("planTitle")}
            </h2>
          </div>
          <dl>
            {plan.map(({ r, letter, picks }) => {
              const rarityLabel = tp(`rarity_${r}`);
              return (
                <div key={r} className="bc-row px-4 py-3.5">
                  <dt className="flex items-center justify-between gap-3">
                    <span className="bc-label text-[11px]">{rarityLabel}</span>
                    {picks.length > 0 && letter && (
                      <LetterChip letter={letter} label={tp("gradeLabel", { letter })} />
                    )}
                  </dt>
                  <dd className="mt-2.5 space-y-2">
                    {picks.length ? (
                      picks.map((c) => (
                        <Link
                          key={c.id}
                          href={`/augments/${c.slug}`}
                          className="flex min-h-10 items-center gap-2.5 text-sm font-semibold text-[var(--color-text-primary)] hover:text-[var(--color-neon-primary)]"
                        >
                          <AugmentIcon
                            src={c.icon}
                            name={c.name}
                            rarity={r}
                            label={rarityLabel}
                            size={30}
                          />
                          <span className="min-w-0 truncate">{c.name}</span>
                        </Link>
                      ))
                    ) : (
                      <span className="text-sm leading-relaxed text-[var(--color-text-secondary)]">
                        {t("noStandout")}
                      </span>
                    )}
                  </dd>
                </div>
              );
            })}

            {boots && (
              <div className="bc-row px-4 py-3.5">
                <dt className="flex items-center justify-between gap-3">
                  <span className="bc-label text-[11px]">{t("boots")}</span>
                  <LetterChip
                    letter={boots.letter}
                    thin={boots.outlined}
                    label={tp("gradeLabelOwn", { letter: boots.letter })}
                  />
                </dt>
                <dd className="mt-2.5 flex items-center gap-2.5 text-sm font-semibold">
                  <Art src={boots.icons[0]} size={30} />
                  <span className="min-w-0 truncate">{boots.names[0]}</span>
                </dd>
              </div>
            )}

            {core.length > 0 && (
              <div className="px-4 py-3.5">
                <dt className="bc-label text-[11px]">{t("core")}</dt>
                <dd className="mt-2.5 space-y-2 text-sm">
                  {core.map((b) => (
                    <div key={b.id} className="font-semibold leading-snug">
                      {b.names.join(" › ")}
                    </div>
                  ))}
                  {core.length > 1 && (
                    <p className="text-xs leading-relaxed text-[var(--color-text-secondary)]">
                      {t("buildsCloseCall")}
                    </p>
                  )}
                </dd>
              </div>
            )}
          </dl>
          <p className="border-t border-[var(--color-border-default)] px-4 py-3 text-[11px] leading-relaxed text-[var(--color-text-muted)]">
            {t("planNote", { champion })}
          </p>
          <div className="grid gap-2 border-t border-[var(--color-border-default)] p-4">
            <Link
              href={`/champions/${payload.champion.slug}/plan`}
              className="bc-btn bc-btn-primary w-full"
            >
              {tn("plan")}
            </Link>
            <Link href={`/pick/${payload.champion.slug}`} className="bc-btn bc-btn-ghost w-full">
              {tp("openPick", { champion })}
            </Link>
          </div>
        </section>

        {payload.boots.length > 0 && (
          <section aria-labelledby="hub-boots" className="bc-card">
            <div className="border-b border-[var(--color-border-default)] px-4 py-3.5">
              <h2 id="hub-boots" className="font-display text-xl font-extrabold uppercase leading-none">
                {t("boots")}
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[var(--color-text-muted)]">
                {t("bootsLead", { champion })}
              </p>
            </div>
            <ol>
              {payload.boots.map((b) => (
                <li key={b.id} className="bc-row flex min-h-[58px] items-center gap-3 px-4 py-2.5 last:border-b-0">
                  <Art src={b.icons[0]} />
                  <div className="min-w-0 flex-1">
                    <div className="font-display text-[15px] font-bold uppercase leading-tight">{b.names[0]}</div>
                    <div className="mt-1 text-xs text-[var(--color-text-secondary)]">
                      {tp("bootsLine", { win: b.winRate.toFixed(1), pick: b.pickRate.toFixed(1) })}
                    </div>
                  </div>
                  <LetterChip
                    letter={b.letter}
                    thin={b.outlined}
                    label={tp("gradeLabelOwn", { letter: b.letter })}
                  />
                </li>
              ))}
            </ol>
          </section>
        )}

        <section aria-labelledby="hub-builds" className="bc-card">
          <div className="border-b border-[var(--color-border-default)] px-4 py-3.5">
            <h2 id="hub-builds" className="font-display text-xl font-extrabold uppercase leading-none">
              {t("buildsHeading")}
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[var(--color-text-muted)]">
              {t("buildsLead", { champion })}
            </p>
          </div>
          {builds.length === 0 ? (
            <p className="px-4 py-4 text-sm text-[var(--color-text-secondary)]">{tp("noBuilds")}</p>
          ) : (
            <ol>
              {builds.map((b) => (
                <li key={b.id} className="bc-row grid grid-cols-[24px_minmax(0,1fr)_auto] gap-2.5 px-4 py-3 last:border-b-0">
                  <span className="font-display text-base font-extrabold text-[var(--color-text-muted)]">{b.rank}</span>
                  <div className="min-w-0 text-sm">
                    <div className="font-semibold leading-snug">{b.names.join(" › ")}</div>
                    <div className="mt-1.5 flex flex-wrap gap-2 font-display text-[10px] font-bold uppercase tracking-[.06em] text-[var(--color-text-muted)]">
                      {b.mostBuilt && <span>{tp("mostBuilt")}</span>}
                      {b.closeCallWithAbove && <span>{tp("buildCloseCall", { a: b.rank - 1, b: b.rank })}</span>}
                    </div>
                  </div>
                  <div className="text-right font-display text-sm tabular-nums">
                    <div className="font-extrabold">{tp("winShort", { win: b.winRate.toFixed(1) })}</div>
                    <div className="mt-1 text-xs font-semibold text-[var(--color-text-secondary)]">
                      {tp("pickShort", { pick: b.pickRate.toFixed(1) })}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </aside>
    </div>
  );
}
