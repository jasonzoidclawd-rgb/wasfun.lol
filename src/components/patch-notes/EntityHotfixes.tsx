import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { formatPatchDate } from "@/lib/patch-notes/chrome";
import { loadCurrentMidPatch } from "@/lib/patch-notes/load-midpatch";
import { leadLanguageName } from "@/lib/patch-notes/mayhem-lead";
import { midPatchEntriesFor } from "@/lib/patch-notes/midpatch";
import { ChangeBadge } from "./ChangeBadge";

/**
 * The hotfix lines Riot wrote for one champion, item or augment in the newest
 * patch, on that entity's own page, so a hotfix shows everywhere the entity
 * does and not only on /patch-notes (Jason, 2026-10-29). Same source and same
 * lines as the patch page card; nothing when Riot named it in no hotfix.
 */
export async function EntityHotfixes({
  englishName,
  locale,
  className = "",
}: {
  /** The entity's English name, as Riot's English section titles it. */
  englishName: string;
  locale: string;
  className?: string;
}) {
  const current = await loadCurrentMidPatch();
  const entries = midPatchEntriesFor(current?.updates, englishName, locale);
  if (!current || entries.length === 0) return null;
  const t = await getTranslations("patchNotes");
  const shown = entries[0].changes[0].patchLocale;
  const article = current.sourceUrl?.replace("/en-us/", `/${shown === "en" ? "en-us" : shown}/`);
  const href = article ? `${article}#${current.updates.anchor}` : undefined;

  return (
    <section aria-labelledby="entity-hotfixes" className={`flex flex-col gap-3 ${className}`}>
      <h2 id="entity-hotfixes" className="bc-h2">{t("midPatchTitle")}</h2>
      {entries.map((entry) => (
        <div key={entry.id} className="max-w-[68ch] border border-[var(--color-border-hover)] bg-[var(--color-bg-secondary)]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--color-border-default)] px-3 py-[9px]">
            <ChangeBadge kind="hotfix" label={`${current.patch} · ${t("midPatchTitle")}`} />
            <time dateTime={entry.date} className="text-[13px] font-medium text-[var(--color-text-muted)]">
              {formatPatchDate(entry.date, locale)}
            </time>
            {href ? (
              <a href={href} target="_blank" rel="noreferrer" className="bc-link ml-auto text-[12.5px]">
                {t("riotSourceShort")}
              </a>
            ) : null}
          </div>
          {entry.changes.map((change, position) => (
            <div key={`${change.name}-${position}`} className="px-3 py-2.5">
              <ul
                data-game-text
                lang={change.native ? undefined : change.patchLocale}
                className="space-y-1 text-[14.5px] leading-[1.55] text-[var(--color-text-secondary)]"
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
          ))}
        </div>
      ))}
      <Link href="/patch-notes#midpatch-title" className="bc-link text-[13px]">
        {t("hotfixAllLink", { patch: current.patch })}
      </Link>
    </section>
  );
}
