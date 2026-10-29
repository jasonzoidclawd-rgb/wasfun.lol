import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { pageMetadata } from "@/lib/seo/page-metadata";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "tools" });
  return pageMetadata({ locale, path: "/tools", title: t("metaTitle") });
}

/** Tools (Broadcast): the secondary utilities that left the top nav. */
export default async function ToolsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("tools");
  const cards = [
    { href: "/items", title: t("itemsTitle"), body: t("itemsBody") },
    { href: "/damage-sim", title: t("simTitle"), body: t("simBody") },
    { href: "/advisor", title: t("advisorTitle"), body: t("advisorBody") },
    { href: "/headliners", title: t("headlinersTitle"), body: t("headlinersBody") },
    { href: "/overlay", title: t("overlayTitle"), body: t("overlayBody") },
    { href: "/feedback", title: t("feedbackTitle"), body: t("feedbackBody") },
  ];
  return (
    <section className="mx-auto max-w-[1100px] pb-[72px] pt-[clamp(32px,5vw,52px)]">
      <h1 className="bc-h1 mt-0">{t("title")}</h1>
      <div className="mt-7 grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr))]">
        {cards.map((c) => (
          <Link
            key={c.href}
            href={c.href}
            className="bc-card bc-card-hover block p-6"
            {...(c.href === "/overlay" ? { "data-track": "overlay_promo_click", "data-track-from": "tools" } : {})}
          >
            <div className="font-display text-[28px] font-extrabold uppercase leading-none text-[var(--color-text-primary)]">{c.title}</div>
            <p className="mt-2.5 text-[15.5px] leading-normal text-[var(--color-text-secondary)]">{c.body}</p>
            <p className="bc-link mt-3.5 text-[13px]">{t("open")}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
