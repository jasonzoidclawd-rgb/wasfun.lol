import { getLocale, getTranslations } from "next-intl/server";
import { getCatalogStatsProvider } from "@/lib/data/catalog-provider";
import { providerMessageKey } from "@/lib/data/stats-provider-shared";
import { Link } from "@/i18n/navigation";
import { readPatchClocks } from "@/lib/data/clocks";
import { FOOTER_EXPLORE_EXTRA, Logo, NAV_ITEMS } from "@/components/ui/nav-config";
import { donateHref } from "@/lib/donate/config";
import { FooterLanguages } from "@/components/ui/FooterLanguages";
import { CHANNEL_LABELS, communityLinks } from "@/lib/community/channels";

export async function Footer() {
  const t = await getTranslations("footer");
  const tc = await getTranslations("common");
  const tn = await getTranslations("nav");
  // A bare "Patch X" in the footer reads as the GAME patch, so it comes from
  // the structural clock — not from meta.json, which is the statistics clock
  // and legitimately trails the live game.
  const { structuralPatch: patch } = await readPatchClocks();
  const provider = getCatalogStatsProvider();
  const year = new Date().getFullYear();
  const donate = donateHref();
  const community = communityLinks(await getLocale());

  const columns: Array<{ title: string; links: Array<{ href: string; label: string }> }> = [
    {
      title: t("exploreTitle"),
      links: [...NAV_ITEMS, ...FOOTER_EXPLORE_EXTRA].map((n) => ({ href: n.href, label: tn(n.key) })),
    },
    {
      title: t("accountTitle"),
      links: [
        { href: "/overlay", label: tn("overlay") },
        { href: "/advisor", label: tn("advisor") },
        { href: "/account", label: tn("account") },
      ],
    },
    {
      title: t("legalTitle"),
      links: [
        { href: "/about", label: t("about") },
        { href: "/privacy", label: t("privacy") },
        { href: "/terms", label: t("terms") },
        { href: "/contact", label: t("contact") },
        { href: "/feedback", label: tn("feedback") },
      ],
    },
  ];

  return (
    <footer className="mt-0 border-t border-[var(--color-border-default)] bg-[#09080d] px-[clamp(16px,4vw,28px)] pb-[calc(96px+env(safe-area-inset-bottom))] pt-10 md:pb-10">
      <div className="mx-auto flex max-w-[1400px] flex-wrap justify-between gap-8">
        <div className="max-w-[420px] flex-[1_1_280px]">
          <Logo size={22} />
          <p className="mt-3.5 text-[13px] leading-[1.55] text-[var(--color-text-secondary)]">{t("tagline")}</p>
          <p className="mt-3.5 text-[13px] leading-[1.55] text-[var(--color-text-muted)]">{t("riotDisclaimer")}</p>
          <p className="mt-2.5 text-[13px] leading-[1.55] text-[var(--color-text-muted)]">
            <a href={provider.url} target="_blank" rel="noopener noreferrer" className="hover:text-[var(--color-text-primary)]">
              {tc(providerMessageKey("dataSource", provider))}
            </a>
            {patch && <> · {tc("patchLabel", { patch })}</>}
          </p>
          {donate && (
            <p className="mt-2.5 text-[13px] leading-[1.55] text-[var(--color-text-muted)]">
              {tn("donateNote")}{" "}
              <a href={donate} target="_blank" rel="noopener noreferrer" className="font-semibold text-[var(--color-rarity-gold)] hover:text-[var(--color-text-primary)]">
                {tn("donateHint")}{"\u00a0→"}
              </a>
            </p>
          )}
          <p className="mt-2.5 text-[13px] text-[var(--color-text-muted)]">{t("copyright", { year })}</p>
        </div>

        <div className="flex flex-wrap gap-10">
          {columns.map((col) => (
            <nav key={col.title} aria-label={col.title} className="flex flex-col gap-2.5">
              <h2 className="font-display text-[13px] font-bold uppercase leading-none tracking-[.12em] text-[var(--color-text-muted)]">
                {col.title}
              </h2>
              {col.links.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="text-[14.5px] font-medium leading-[1.2] text-[var(--color-text-secondary)] transition-colors hover:text-[var(--color-text-primary)]"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          ))}
          <nav aria-label={t("communityTitle")} className="flex flex-col gap-2.5">
            <h2 className="font-display text-[13px] font-bold uppercase leading-none tracking-[.12em] text-[var(--color-text-muted)]">
              {t("communityTitle")}
            </h2>
            {community.map((link) => (
              <a
                key={link.channel}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                data-track="community_click"
                data-track-channel={link.channel}
                data-track-from="footer"
                className="text-[14.5px] font-medium leading-[1.2] text-[var(--color-text-secondary)] transition-colors hover:text-[var(--color-text-primary)]"
              >
                {CHANNEL_LABELS[link.channel]}{"\u00a0↗"}
              </a>
            ))}
          </nav>
        </div>
      </div>
      <FooterLanguages />
    </footer>
  );
}
