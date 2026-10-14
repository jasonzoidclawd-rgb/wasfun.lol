import { getTranslations } from "next-intl/server";
import { LetterChip } from "@/components/grades/LetterChip";
import type { PickPayload } from "@/lib/score/pick-payload";

const BUILDS_SHOWN = 5;

function ItemIcon({ src, size }: { src: string | null; size: number }) {
  return (
    <span
      className="inline-flex flex-none items-center justify-center overflow-hidden border border-[var(--color-border-hover)] bg-[var(--color-bg-elevated)]"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- build-time local asset, fixed size
        <img src={src} alt="" width={size} height={size} loading="lazy" decoding="async" />
      ) : (
        <span className="h-3 w-3 rotate-45 bg-[var(--color-text-muted)]" />
      )}
    </span>
  );
}

/**
 * The champion's boots (graded as one decision set) and its ranked core build
 * paths, from the same score-pack payload the Pick and Plan screens use. The
 * page passes null when the statistics kill switch is on.
 */
export async function ChampionBuilds({ championName, payload }: { championName: string; payload: PickPayload | null }) {
  if (!payload || (payload.boots.length === 0 && payload.builds.length === 0)) return null;
  const t = await getTranslations("pick");
  const td = await getTranslations("champDetail");
  const builds = payload.builds.slice(0, BUILDS_SHOWN);

  return (
    <section aria-labelledby="champion-builds" className="border-t border-[var(--color-border-default)] py-10">
      <h2 id="champion-builds" className="bc-h2">{td("buildsTitle")}</h2>
      <div className="mt-6 grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        {payload.boots.length > 0 && (
          <div>
            <h3 className="bc-label">{td("buildsBoots")}</h3>
            <ul className="mt-3 border-t border-[var(--color-border-hover)]">
              {payload.boots.map((b) => (
                <li key={b.id} className="flex min-h-14 items-center gap-3 border-b border-[var(--color-border-row)] py-2">
                  <ItemIcon src={b.icons[0]} size={36} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display text-[17px] font-bold uppercase leading-none text-[var(--color-text-primary)]">
                      {b.names[0]}
                    </span>
                    <span className="mt-1.5 block text-[13px] leading-none text-[var(--color-text-muted)] tabular">
                      {t("bootsLine", { win: b.winRate.toFixed(1), pick: b.pickRate.toFixed(1) })}
                    </span>
                  </span>
                  <LetterChip letter={b.letter} thin={b.outlined} label={t("gradeLabelOwn", { letter: b.letter })} />
                </li>
              ))}
            </ul>
          </div>
        )}
        <div>
          <h3 className="bc-label">{t("buildOrderHeading")}</h3>
          {builds.length === 0 ? (
            <p className="mt-3 text-[14.5px] text-[var(--color-text-muted)]">{t("noBuilds")}</p>
          ) : (
            <ol className="mt-3 border-t border-[var(--color-border-hover)]">
              {builds.map((b) => (
                <li key={b.id} className="flex items-center gap-3 border-b border-[var(--color-border-row)] py-3">
                  <span className="w-6 flex-none font-display text-[22px] font-extrabold leading-none text-[var(--color-text-muted)] tabular">
                    {b.rank}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5" aria-hidden="true">
                      {b.icons.map((src, i) => (
                        <span key={i} className="flex items-center gap-1.5">
                          {i > 0 && <span className="text-[var(--color-text-muted)]">›</span>}
                          <ItemIcon src={src} size={32} />
                        </span>
                      ))}
                    </span>
                    <span className="mt-2 block text-[14px] leading-snug text-[var(--color-text-secondary)]">{b.names.join(" › ")}</span>
                    {b.mostBuilt && (
                      <span className="mt-1.5 inline-block border border-[var(--color-border-hover)] px-1.5 py-0.5 font-display text-[12px] font-bold uppercase leading-none tracking-[.08em] text-[var(--color-text-secondary)]">
                        {t("mostBuilt")}
                      </span>
                    )}
                    {b.closeCallWithAbove && (
                      <span className="mt-1.5 block text-[13px] font-semibold text-[var(--color-text-secondary)]">
                        {t("buildCloseCall", { a: b.rank - 1, b: b.rank })}
                      </span>
                    )}
                  </span>
                  <span className="flex-none text-right">
                    <span className="block font-display text-[17px] font-bold leading-none text-[var(--color-text-primary)] tabular">
                      {t("winShort", { win: b.winRate.toFixed(1) })}
                    </span>
                    <span className="mt-1.5 block text-[13px] leading-none text-[var(--color-text-muted)] tabular">
                      {t("pickShort", { pick: b.pickRate.toFixed(1) })}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          )}
          <p className="mt-3 max-w-[68ch] text-[12.5px] leading-snug text-[var(--color-text-muted)]">
            {t("buildCaveat", { champion: championName })}
          </p>
        </div>
      </div>
    </section>
  );
}
