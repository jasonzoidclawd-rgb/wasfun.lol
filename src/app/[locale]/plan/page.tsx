import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { PlanPicker } from "@/components/champion-plans/PlanPicker";
import { readChampionsFile } from "@/lib/data/read-public-file";
import { localizedName, type LocalizedNameRecord } from "@/lib/i18n/localized-name";
import { languageAlternates, localizedUrl } from "@/lib/site";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "planMeter" });
  return {
    title: t("pickerTitle"),
    description: t("pickerLead"),
    alternates: { canonical: localizedUrl("/plan", locale as Locale), languages: languageAlternates("/plan") },
  };
}

/** Champion plans picker (Broadcast). */
export default async function PlanPickerPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { champions } = await readChampionsFile<{ champions: (LocalizedNameRecord & { slug: string; icon: string; tier?: string | null })[] }>();
  return (
    <PlanPicker champions={champions.map((c) => ({ slug: c.slug, name: localizedName(c, locale), en: c.name, icon: c.icon, tier: c.tier ?? null }))} />
  );
}
