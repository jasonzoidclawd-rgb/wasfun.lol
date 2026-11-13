import { getTranslations } from "next-intl/server";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildFaqJsonLd, type FaqItem } from "@/lib/seo/faq";

/**
 * The page's live numbers as questions and answers, always open (no
 * collapsed text for readers or crawlers to miss), with the same text as
 * FAQPage JSON-LD. Nothing when there is nothing to answer. Ends with a
 * request to name the patch and link the page when quoting the numbers.
 */
export async function EntityFaq({ items, url, locale, className = "" }: { items: FaqItem[]; url: string; locale: string; className?: string }) {
  if (!items.length) return null;
  const t = await getTranslations("faq");
  return (
    <section aria-labelledby="entity-faq" className={className}>
      <JsonLd data={buildFaqJsonLd(items, url, locale)} />
      <h2 id="entity-faq" className="bc-h2 mb-4">{t("title")}</h2>
      <dl className="flex flex-col gap-5">
        {items.map((item) => (
          <div key={item.question}>
            <dt className="text-[15px] font-semibold leading-snug text-[var(--color-text-primary)]">{item.question}</dt>
            <dd data-game-text={item.gameText} className="mt-1.5 text-[14.5px] leading-normal text-[var(--color-text-secondary)]">{item.answer}</dd>
          </div>
        ))}
      </dl>
      {/* a credit with a link is how a page with no backlinks gets cited (hexdata.com.cn does this on every data page) */}
      <p className="mt-6 text-xs text-[var(--color-text-muted)]">{t("cite", { url })}</p>
    </section>
  );
}
