import { getTranslations } from "next-intl/server";
import { leadLanguageName, pickMayhemLead } from "@/lib/patch-notes/mayhem-lead";
import type { PatchMayhemNotes } from "@/lib/types";

/**
 * Riot's opening words for the ARAM: Mayhem section: the first two sentences,
 * quoted as Riot wrote them, with a link to the article they come from
 * (owner decision 2026-10-22). In the reader's language when Riot's article
 * exists in it; otherwise the nearest language, named on the caption. Nothing
 * of ours is added to the quote, and no lead means no card.
 */
export async function MayhemLead({
  notes,
  locale,
  patch,
  sourceUrl,
}: {
  notes: PatchMayhemNotes | null | undefined;
  locale: string;
  patch: string;
  sourceUrl?: string;
}) {
  const lead = pickMayhemLead(notes, locale);
  if (!lead) return null;
  const t = await getTranslations("patchNotes");
  // The scraper read this passage from the article at this address, so it is the page the quote comes from.
  const href = sourceUrl ? sourceUrl.replace("/en-us/", `/${lead.patchLocale === "en" ? "en-us" : lead.patchLocale}/`) : undefined;

  return (
    <figure className="bc-card px-5 py-5">
      <blockquote
        cite={href}
        lang={lead.native ? undefined : lead.patchLocale}
        className="border-l-2 border-[var(--color-neon-primary)] pl-4 text-[17px] leading-[1.6] text-[var(--color-text-primary)] sm:text-[19px]"
      >
        {lead.text}
      </blockquote>
      <figcaption className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-[var(--color-text-muted)]">
        <span>{t("mayhemLeadCite", { patch })}</span>
        {href ? (
          <a href={href} target="_blank" rel="noreferrer" className="bc-link">
            {t("riotSourceShort")}
          </a>
        ) : null}
        {lead.native ? null : <span>· {t("mayhemLeadLanguage", { language: leadLanguageName(lead.patchLocale, locale) })}</span>}
      </figcaption>
    </figure>
  );
}
