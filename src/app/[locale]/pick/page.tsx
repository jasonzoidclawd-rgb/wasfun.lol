import { ClientMessages } from "@/components/i18n/ClientMessages";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PickChooser } from "@/components/pick/PickChooser";
import { readChampionsFile } from "@/lib/data/read-public-file";
import { localizedName, type LocalizedNameRecord } from "@/lib/i18n/localized-name";
import { loadIconIndex } from "@/lib/score/assets";
import { pageMetadata } from "@/lib/seo/page-metadata";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "pick" });
  return pageMetadata({ locale, path: "/pick", title: t("chooseTitle"), description: t("chooseLead") });
}

export default async function PickIndex({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { champions } = await readChampionsFile<{ champions: (LocalizedNameRecord & { slug: string; tier?: string | null })[] }>();
  const icons = loadIconIndex();
  const collator = new Intl.Collator(locale, { sensitivity: "base" });
  const list = champions
    .map((c) => ({ slug: c.slug, name: localizedName(c, locale), icon: icons.champion(c.slug), tier: c.tier ?? null }))
    .sort((a, b) => collator.compare(a.name, b.name));
  return <ClientMessages scope="pick"><PickChooser champions={list} /></ClientMessages>;
}
