import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { HeadlinerBackdrop, LOGO_CLEARANCE } from "@/components/headliners/HeadlinerBackdrop";
import { headlinerArt } from "@/lib/headliner-art";
import { localizeHeadliners, type HeadlinersFile } from "@/lib/headliners";

/**
 * The Mayhem patch's first fact: the Headliner bands and the rule each adds,
 * as Riot's client words them in the reader's language. Hidden when the file
 * has no usable band; a PBE file says so instead of claiming the live game.
 */
export async function HeadlinerStrip({ file, locale }: { file: HeadlinersFile; locale: string }) {
  const bands = localizeHeadliners(file, locale);
  if (!bands.length) return null;
  const t = await getTranslations("patchNotes");
  const th = await getTranslations("headliners");

  return (
    <section aria-labelledby="patch-headliners" className="bc-card">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-[var(--color-border-default)] px-5 pb-4 pt-5">
        <div className="min-w-0">
          <h2 id="patch-headliners" className="bc-h2 text-[26px]">
            {th("title")}
          </h2>
          <p className="mt-1.5 text-[13px] text-[var(--color-text-muted)]">
            {file.channel === "pbe" ? th("previewNote") : th("liveNote")}
          </p>
        </div>
        <Link href="/headliners" className="bc-link text-[13px]">
          {t("headlinersAll", { count: bands.length })}
        </Link>
      </header>
      <ul className="flex snap-x gap-3 overflow-x-auto px-5 py-4 sm:grid sm:overflow-visible sm:[grid-template-columns:repeat(auto-fit,minmax(210px,1fr))]">
        {bands.map((band) => (
          <li key={band.id} className="w-[220px] flex-none snap-start sm:w-auto">
            <Link
              href={`/headliners#${band.id}`}
              className={`group relative isolate block h-full min-h-[108px] overflow-hidden border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] p-3.5 hover:border-[var(--color-border-hover)] ${headlinerArt(band.id)?.logo ? LOGO_CLEARANCE : ""}`}
            >
              <HeadlinerBackdrop bandId={band.id} />
              <span className="font-display block text-[20px] font-extrabold uppercase leading-[1.1] text-[var(--color-text-primary)] [text-shadow:0_1px_3px_rgb(0_0_0/0.9)] group-hover:text-[var(--color-neon-primary)]">
                {band.title}
              </span>
              <span className="mt-2 block text-[13px] leading-[1.45] text-[var(--color-text-primary)]/90 [text-shadow:0_1px_2px_rgb(0_0_0/0.9)]">{band.rule}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
