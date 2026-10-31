import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { overlayDownloadEnabled } from "@/lib/plans/flags";

export type OverlayPromoFrom = "augment" | "plan";

/**
 * One line pointing at /overlay from a page that shows grades: never a banner,
 * and nothing while the overlay cannot be downloaded. Clicks count in Clarity
 * as `overlay_promo_click`, tagged with the page they came from.
 */
export async function OverlayPromo({ from }: { from: OverlayPromoFrom }) {
  if (!overlayDownloadEnabled()) return null;
  const t = await getTranslations("overlay");
  return (
    <Link
      href="/overlay"
      data-track="overlay_promo_click"
      data-track-from={from}
      className="bc-link inline-flex min-h-11 items-center text-[13px]"
    >
      {t("promo")}
    </Link>
  );
}
