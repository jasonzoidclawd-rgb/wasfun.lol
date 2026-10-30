"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { EntityFrame, frameGrade } from "@/components/entities/EntityFrame";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { Delta } from "@/components/ui/broadcast";
import { useSessionHint } from "@/lib/auth/useSessionHint";
import type { AugmentChampionRow, AugmentChampionsResponse } from "@/lib/api/augment-champions";
import { formatDecimal } from "@/lib/i18n/format-decimal";

const COLS = "grid grid-cols-[minmax(0,1fr)_64px_72px] gap-x-2.5";

/**
 * The strong / weak champion lists of an augment page. The server renders the
 * short lists for everyone (and for crawlers); a signed-in visitor gets the
 * longer ones from /api/augments/champions, and a signed-out one is offered a
 * one-tap Google sign-in when there are more to see.
 */
export function AugmentChampionLists({
  augmentId,
  name,
  wr,
  initial,
  more,
}: {
  augmentId: string;
  name: string;
  wr: string;
  initial: { strong: AugmentChampionRow[]; weak: AugmentChampionRow[] };
  /** whether either side has more qualifying champions than the short lists show */
  more: boolean;
}) {
  const t = useTranslations("augments");
  const tl = useTranslations("augList");
  const locale = useLocale();
  const pathname = usePathname();
  const hint = useSessionHint();
  const [lists, setLists] = useState(initial);
  const [needsSignIn, setNeedsSignIn] = useState(false);

  useEffect(() => {
    if (!more || !hint?.signedIn) return;
    let live = true;
    fetch(`/api/augments/champions?id=${encodeURIComponent(augmentId)}&locale=${encodeURIComponent(locale)}`, { credentials: "same-origin" })
      .then(async (r) => {
        if (r.status === 401) return live && setNeedsSignIn(true);
        if (!r.ok) return;
        const d = (await r.json()) as AugmentChampionsResponse;
        if (live && d.available) setLists({ strong: d.strong, weak: d.weak });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [augmentId, locale, more, hint?.signedIn]);

  const rows = (list: AugmentChampionRow[], label: string) => (
    <div>
      <h3 className="sr-only">{label}</h3>
      <div className={`${COLS} border-b border-[var(--color-border-hover)] pb-[7px] font-display text-[11.5px] font-bold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]`}>
        <span>{label}</span>
        <span className="text-right text-[var(--color-text-primary)]">WR</span>
        <span>{tl("synVsAll")}</span>
      </div>
      <ol>
        {list.map((c) => (
          <li key={c.slug}>
            <Link href={`/champions/${c.slug}`} className={`${COLS} min-h-11 items-center border-b border-[var(--color-border-row)] py-1 hover:bg-[var(--color-bg-card-hover)]`}>
              <span className="flex min-w-0 items-center gap-2.5">
                <EntityFrame src={c.icon} name={c.name} grade={frameGrade(c.tier)} size={28} decorative />
                <span className="truncate font-display text-[15px] font-bold uppercase leading-[1.1] text-[var(--color-text-primary)]">{c.name}</span>
              </span>
              <span className="text-right font-display text-[19px] font-extrabold leading-none tabular">
                {formatDecimal(c.wr, 1, locale)}
                <span className="text-xs text-[var(--color-text-muted)]">%</span>
              </span>
              <Delta value={c.lift} />
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );

  const offerSignIn = more && hint !== null && (!hint.signedIn || needsSignIn);

  return (
    <>
      {/* side by side from tablet width up, so a longer signed-in list grows both columns evenly */}
      <div className="grid gap-x-12 gap-y-6 md:grid-cols-2">
        {lists.strong.length ? (
          rows(lists.strong, t("whoStrong"))
        ) : (
          <p className="text-[14.5px] leading-normal text-[var(--color-text-secondary)]">{t("whoNone", { name, wr })}</p>
        )}
        {lists.weak.length > 0 && rows(lists.weak, t("whoWeak"))}
      </div>
      {offerSignIn && (
        <div className="flex flex-col items-start gap-3 border border-[oklch(0.74_0.19_295_/_0.4)] bg-[linear-gradient(100deg,oklch(0.74_0.19_295_/_0.14),oklch(0.74_0.19_295_/_0.02)_70%)] px-4 py-3.5">
          <p className="text-[14.5px] font-medium leading-[1.4] text-[#dcd8e4]">{t("whoMoreLead", { name })}</p>
          <GoogleSignInButton next={pathname} label={t("whoMoreCta")} size="medium" deferScript />
        </div>
      )}
    </>
  );
}
