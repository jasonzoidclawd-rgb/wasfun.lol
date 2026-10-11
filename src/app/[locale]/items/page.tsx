import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { readFile } from "fs/promises";
import path from "path";
import { ItemsClient, type ItemListRow } from "@/components/items/ItemsClient";
import { itemGrade } from "@/lib/items/build-rate";
import { itemClass, itemIdentifier, mayhemCatalog, type ItemsFile } from "@/lib/items/catalog";
import { localizedName } from "@/lib/i18n/localized-name";
import type { Locale } from "@/i18n/routing";
import { languageAlternates, localizedUrl } from "@/lib/site";

async function loadItemsData(): Promise<ItemsFile | null> {
  try {
    const filePath = path.join(process.cwd(), "public", "data", "items.json");
    const raw = await readFile(filePath, "utf-8");
    return JSON.parse(raw) as ItemsFile;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "items" });
  const route = "/items";
  const title = t("title");
  const description = t("subtitle");
  const url = localizedUrl(route, locale as Locale);

  return {
    title,
    description,
    alternates: {
      canonical: url,
      languages: languageAlternates(route),
    },
    openGraph: { title, description, url, locale },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function ItemsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("items");

  const data = await loadItemsData();
  if (!data) {
    return (
      <div className="py-20 text-center text-[var(--color-text-muted)]">
        <p className="mb-2 text-lg">Items data not yet generated.</p>
        <p className="text-sm">Run <code className="rounded bg-[var(--color-bg-card)] px-1.5 py-0.5 text-xs">npm run update-data</code> to generate it.</p>
      </div>
    );
  }

  // Mayhem items only (lib/items/catalog): other modes' copies of an item
  // carry old art and old stats. Only the build-rate letter reaches the page.
  const { exclusive, items } = mayhemCatalog(data);
  const rows: ItemListRow[] = [...exclusive, ...items].flatMap((item) => {
    const ident = itemIdentifier(item);
    if (!ident) return [];
    return [{
      ident,
      name: localizedName(item, locale),
      en: item.name,
      icon: item.icon,
      cost: item.cost,
      cls: itemClass(item),
      tag: item.mayhemTag ?? null,
      categories: item.categories ?? [],
      grade: itemGrade(item.name),
    }];
  });

  return (
    <ItemsClient
      rows={rows}
      header={
        <>
          <div className="bc-kicker">{t("kicker", { count: rows.length })}</div>
          <h1 className="bc-h1">{t("title")}</h1>
          <p className="mt-3.5 max-w-[560px] text-[15.5px] leading-normal text-[var(--color-text-secondary)]">{t("subtitle")}</p>
          <p className="mt-2 max-w-[560px] text-[13.5px] leading-normal text-[var(--color-text-muted)]">{t("buildRateNote")}</p>
        </>
      }
    />
  );
}
