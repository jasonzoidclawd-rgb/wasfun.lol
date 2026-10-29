import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { formatPatchDate } from "@/lib/patch-notes/chrome";
import { patchEntityName, type PatchEntityIndex } from "@/lib/patch-notes/entity-index";
import { leadLanguageName } from "@/lib/patch-notes/mayhem-lead";
import { midPatchEntityHref, pickMidPatchEntries } from "@/lib/patch-notes/midpatch";
import type { PatchMidPatchUpdates } from "@/lib/types";
import { PatchEntityIcon } from "./PatchEntityIcon";

/**
 * Riot's Mid-Patch Updates: what Riot changed after the patch went live, as
 * Riot wrote it, with a link to the section (owner decision 2026-10-29). Some
 * of these never reach the game files, so the file rows below cannot show
 * them. Only changes that touch the mode are listed; none means no card.
 */
export async function MidPatchUpdates({
  updates,
  entities,
  locale,
  patch,
  sourceUrl,
}: {
  updates: PatchMidPatchUpdates | null | undefined;
  entities: PatchEntityIndex | null;
  locale: string;
  patch: string;
  sourceUrl?: string;
}) {
  const entries = pickMidPatchEntries(updates, entities, locale);
  if (!updates || entries.length === 0) return null;
  const t = await getTranslations("patchNotes");
  const shown = entries[0].changes[0].patchLocale;
  const article = sourceUrl?.replace("/en-us/", `/${shown === "en" ? "en-us" : shown}/`);
  const href = article ? `${article}#${updates.anchor}` : undefined;

  return (
    <section aria-labelledby="midpatch-title" className="bc-card px-5 py-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="midpatch-title" className="bc-h2 text-[26px]">{t("midPatchTitle")}</h2>
        <span className="text-[12.5px] text-[var(--color-text-muted)]">
          {t("midPatchCite", { patch })}
          {href ? (
            <>
              {" "}
              <a href={href} target="_blank" rel="noreferrer" className="bc-link">
                {t("riotSourceShort")}
              </a>
            </>
          ) : null}
        </span>
      </div>
      <div className="mt-4 space-y-5">
        {entries.map((entry) => (
          <div key={entry.id}>
            <h3 className="bc-label text-[12px]">
              <time dateTime={entry.date}>{formatPatchDate(entry.date, locale)}</time>
            </h3>
            <ul className="mt-2 space-y-3">
              {entry.changes.map((change, position) => {
                const name = change.entity
                  ? patchEntityName(change.entity.info, undefined, change.name, locale)
                  : change.name;
                return (
                  <li key={`${change.name}-${position}`} className="flex gap-3">
                    {change.entity ? (
                      <PatchEntityIcon type={change.entity.type} info={change.entity.info} name={name} size={36} />
                    ) : null}
                    <div className="min-w-0">
                      {change.entity ? (
                        <Link href={midPatchEntityHref(change.entity)} className="bc-name hover:text-[var(--color-neon-primary)]">
                          {name}
                        </Link>
                      ) : (
                        <span className="bc-name">{name}</span>
                      )}
                      <ul
                        lang={change.native ? undefined : change.patchLocale}
                        className="mt-1 space-y-1 text-[14.5px] leading-[1.55] text-[var(--color-text-secondary)]"
                      >
                        {change.lines.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                      {change.native ? null : (
                        <p className="mt-1 text-[12px] text-[var(--color-text-muted)]">
                          {t("mayhemLeadLanguage", { language: leadLanguageName(change.patchLocale, locale) })}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
