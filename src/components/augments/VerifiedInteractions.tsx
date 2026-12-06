import { Fragment } from "react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { VerifiedInteraction } from "@/lib/augments/verified-interactions";

export type ResolvedInteractionRow = {
  targets: { slug: string; name: string }[];
  topic: string | null;
  source: VerifiedInteraction["source"];
  text: string;
};

export async function VerifiedInteractions({
  rows,
  wikiUrl,
}: {
  rows: ResolvedInteractionRow[];
  wikiUrl: string;
}) {
  if (!rows.length) return null;
  const t = await getTranslations("augments");

  return (
    <section aria-labelledby="augment-interactions" className="max-w-[68ch]">
      <h2 id="augment-interactions" className="bc-h2">
        {t("interactionsTitle")}
      </h2>
      <ul className="mt-4 flex flex-col gap-3">
        {rows.map((row, index) => {
          const sourceLabel =
            row.source.kind === "patchNotes"
              ? t("interactionSourcePatch", { patch: row.source.patch })
              : t("interactionSourceWiki");
          const sourceHref = row.source.kind === "patchNotes" ? row.source.url : wikiUrl;

          return (
            <li
              key={index}
              className="border border-[var(--color-border-hover)] bg-[var(--color-bg-secondary)] px-3.5 py-3"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <div className="text-[15px] font-bold leading-snug text-[var(--color-text-primary)]">
                  {row.targets.length > 0
                    ? row.targets.map((target, i) => (
                        <Fragment key={target.slug}>
                          {i > 0 && <span className="mx-1.5 text-[var(--color-text-muted)]">·</span>}
                          <Link
                            href={`/augments/${target.slug}`}
                            prefetch={false}
                            className="text-[var(--color-neon-primary)] underline underline-offset-4"
                          >
                            {target.name}
                          </Link>
                        </Fragment>
                      ))
                    : row.topic}
                </div>
                {sourceHref ? (
                  <a
                    href={sourceHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bc-link text-[12.5px]"
                  >
                    {sourceLabel} ↗
                  </a>
                ) : (
                  <span className="text-[12.5px] font-medium text-[var(--color-text-muted)]">
                    {sourceLabel}
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-[15px] leading-[1.55] text-[var(--color-text-secondary)]">
                {row.text}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
