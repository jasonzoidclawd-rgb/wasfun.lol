import { getTranslations } from "next-intl/server";
import { gearLinks } from "@/lib/affiliate/config";
import { LegalSection } from "@/components/legal/LegalArticle";

/** The owner's gear with affiliate links, plus the disclosure; nothing while the flag is off or the list is empty. */
export async function GearLinks({ locale }: { locale: string }) {
  const items = gearLinks(locale);
  if (items.length === 0) return null;
  const t = await getTranslations("about");
  return (
    <LegalSection heading={t("gearTitle")}>
      <p>{t("gearIntro")}</p>
      <ul className="mt-3 list-disc pl-5">
        {items.map((item) => (
          <li key={item.id}>
            <a
              href={item.href}
              target="_blank"
              rel="sponsored noopener noreferrer"
              data-affiliate={item.id}
              className="font-medium text-[var(--color-neon-primary)] hover:underline"
            >
              {item.label} ↗
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-[var(--color-text-muted)]">{t("gearDisclosure")}</p>
    </LegalSection>
  );
}
