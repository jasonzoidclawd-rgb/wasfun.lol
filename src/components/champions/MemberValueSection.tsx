import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

/**
 * The single member-value statement on the champion detail page.
 *
 * It sits once, after the free factual content (abilities, base stats) and
 * immediately before the member capabilities it describes, so the paid
 * proposition is discoverable without the page reading as a pricing page.
 *
 * Three states, three different things to say:
 *  - member            → no pitch at all, only the statistical scope note
 *  - signed-in non-member → "redeem a code": signing in is not the blocker,
 *                           an active entitlement is
 *  - signed out        → "see membership"
 *
 * The section never renders a statistic. It names capabilities, because our
 * source publishes one win rate per augment across all champions: per-champion
 * augment win rates do not exist in our data and we do not estimate them.
 * That is stated on the page rather than papered over.
 */
export async function MemberValueSection({
  championName,
  isAuthenticated,
  isMember,
}: {
  championName: string;
  isAuthenticated: boolean;
  isMember: boolean;
}) {
  const t = await getTranslations("champion");

  // Members already hold everything listed below, so they get the scope note
  // and nothing else. Selling to a paying reader is noise.
  if (isMember) {
    return (
      <div className="mb-3 sm:mb-6 border-t border-[var(--color-border-row)] pt-4">
        <p className="max-w-2xl text-[13px] leading-[1.5] text-[var(--color-text-muted)]">
          {t("memberSynergyTruth")}
        </p>
      </div>
    );
  }

  const items = [
    t("memberItemMatrix"),
    t("memberItemMechanics", { champion: championName }),
    t("memberItemRankings", { champion: championName }),
    t("memberItemPool", { champion: championName }),
    t("memberItemCombos"),
    t("memberItemUnlimited"),
    t("memberItemFollow"),
  ];

  return (
    <section
      aria-labelledby="champion-member-value"
      className="mb-3 sm:mb-6 border-t border-[var(--color-border-hover)] pt-7"
    >
      <h2
        id="champion-member-value"
        className="font-display text-[22px] font-extrabold uppercase leading-none text-[var(--color-text-primary)]"
      >
        {t("memberTitle", { champion: championName })}
      </h2>
      <p className="mt-2 max-w-2xl text-[14.5px] leading-[1.5] text-[var(--color-text-muted)]">
        {t("memberLead", { champion: championName })}
      </p>

      <ul className="mt-4 max-w-3xl gap-x-10 sm:columns-2">
        {items.map((item) => (
          <li
            key={item}
            className="mb-1.5 break-inside-avoid border-b border-[var(--color-border-row)] pb-1.5 text-[14px] font-medium leading-[1.45] text-[var(--color-text-secondary)]"
          >
            {item}
          </li>
        ))}
      </ul>

      <p className="mt-4 max-w-2xl text-[13px] leading-[1.5] text-[var(--color-text-muted)]">
        {t("memberSynergyTruth")}
      </p>

      <Link href="/membership" className="bc-btn bc-btn-primary mt-[22px]">
        {isAuthenticated ? t("memberCtaSignedIn") : t("memberCta")}
      </Link>
    </section>
  );
}
