import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { lookupPatchEntity, patchEntityName, type PatchEntityIndex } from "@/lib/patch-notes/entity-index";
import {
  newAugmentsStatus,
  resolveMayhemAugments,
  type AugmentRarity,
  type ResolvedAugmentName,
  type RosterAugmentRef,
} from "@/lib/patch-notes/mayhem-augments";
import type { PatchMayhemNotes } from "@/lib/types";
import { PatchEntityIcon } from "./PatchEntityIcon";

const RARITY_CLASS: Record<AugmentRarity, string> = {
  silver: "rarity-silver",
  gold: "rarity-gold",
  prismatic: "rarity-prismatic",
};
const RARITY_TEXT: Record<AugmentRarity, string> = {
  silver: "text-[var(--color-rarity-silver)]",
  gold: "text-[var(--color-rarity-gold)]",
  prismatic: "text-[var(--color-rarity-prismatic)]",
};

/**
 * Riot's removed and new augments for this patch, by name. Riot names them in
 * its notes before the game files do: a name our roster already knows links to
 * its page with the localized name and art; any other stays Riot's English
 * name and says nothing more about the augment.
 */
export async function MayhemAugments({
  notes,
  roster,
  entities,
  locale,
  patch,
  sourceUrl,
}: {
  notes: PatchMayhemNotes | null | undefined;
  roster: RosterAugmentRef[];
  entities: PatchEntityIndex | null;
  locale: string;
  patch: string;
  sourceUrl?: string;
}) {
  const result = resolveMayhemAugments(notes, roster);
  if (!result) return null;
  const t = await getTranslations("patchNotes");
  const rarityName = (rarity: AugmentRarity) => t(`hotfix.rarities.${rarity}`);
  const status = newAugmentsStatus(result.counts);

  const displayName = (augment: ResolvedAugmentName) => {
    const info = augment.slug ? lookupPatchEntity(entities, { type: "augment", slug: augment.slug }) : null;
    return { info, name: patchEntityName(info, undefined, augment.name, locale) };
  };

  const source = (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-[var(--color-text-muted)]">
      <span>{t("mayhemSource", { patch })}</span>
      {sourceUrl ? (
        <a href={sourceUrl} target="_blank" rel="noreferrer" className="bc-link">
          {t("riotSourceShort")}
        </a>
      ) : null}
    </p>
  );

  return (
    <div className="space-y-3">
      {source}
      <div className="grid items-start gap-5 lg:grid-cols-2">
        {result.removed.length ? (
          <section aria-labelledby="mayhem-removed" className="bc-card">
            <header className="border-b border-[var(--color-border-default)] px-5 pb-4 pt-5">
              <div className="font-display tabular text-[40px] font-extrabold leading-none text-[var(--color-text-primary)]">
                {result.counts.removed}
              </div>
              <h2 id="mayhem-removed" className="bc-label mt-2 text-[13px]">
                {t("mayhemRemovedTitle")}
              </h2>
            </header>
            <ul className="grid sm:grid-cols-2">
              {result.removed.map((augment) => {
                const { info, name } = displayName(augment);
                return (
                  <li key={augment.name} className="bc-row flex items-center gap-3 px-5 py-2.5">
                    <PatchEntityIcon
                      type="augment"
                      info={info ?? { name: augment.name }}
                      name={name}
                      rarityLabel={info?.rarity ? rarityName(info.rarity as AugmentRarity) : ""}
                      retired
                      size={28}
                    />
                    {augment.slug ? (
                      <Link
                        href={`/augments/${augment.slug}`}
                        className="min-w-0 truncate text-[14px] font-medium text-[var(--color-text-primary)] hover:text-[var(--color-neon-primary)]"
                      >
                        {name}
                      </Link>
                    ) : (
                      <span className="min-w-0 truncate text-[14px] font-medium text-[var(--color-text-secondary)]">{name}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {result.added.length ? (
          <section aria-labelledby="mayhem-new" className="bc-card">
            <header className="border-b border-[var(--color-border-default)] px-5 pb-4 pt-5">
              <div className="font-display tabular text-[40px] font-extrabold leading-none text-[var(--color-text-primary)]">
                {result.counts.added}
              </div>
              <h2 id="mayhem-new" className="bc-label mt-2 text-[13px]">
                {t("mayhemNewTitle")}
              </h2>
              <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[13px] font-semibold text-[var(--color-text-secondary)]">
                {result.addedByRarity
                  .filter((group) => group.rarity)
                  .map((group) => (
                    <span key={group.rarity} className={`tabular ${RARITY_TEXT[group.rarity as AugmentRarity]}`}>
                      {t("mayhemRarityTally", {
                        rarity: rarityName(group.rarity as AugmentRarity),
                        count: group.augments.length,
                      })}
                    </span>
                  ))}
              </p>
              <p className="mt-2 text-[13px] leading-[1.5] text-[var(--color-text-secondary)]">
                {status === "none"
                  ? t("mayhemNewNone")
                  : status === "partial"
                    ? t("mayhemNewPartial", { named: result.counts.addedResolved, total: result.counts.added })
                    : null}
                {status === "none" || status === "partial" ? ` ${t("mayhemNewPending")}` : null}
              </p>
            </header>
            <div className="space-y-4 px-5 py-4">
              {result.addedByRarity.map((group) => (
                <ul key={group.rarity ?? "unknown"} className="flex flex-wrap gap-2">
                  {group.augments.map((augment) => {
                    const { info, name } = displayName(augment);
                    const chip = `inline-flex items-center gap-1.5 px-2 py-1 text-[13px] font-medium ${
                      group.rarity ? RARITY_CLASS[group.rarity] : "border border-[var(--color-border-default)] text-[var(--color-text-secondary)]"
                    }`;
                    return (
                      <li key={augment.name}>
                        {augment.slug ? (
                          <Link href={`/augments/${augment.slug}`} className={`${chip} hover:brightness-125`}>
                            <PatchEntityIcon
                              type="augment"
                              info={info ?? { name: augment.name, rarity: group.rarity ?? undefined }}
                              name={name}
                              rarityLabel={group.rarity ? rarityName(group.rarity) : ""}
                              size={20}
                            />
                            {name}
                          </Link>
                        ) : (
                          <span className={chip}>{name}</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
