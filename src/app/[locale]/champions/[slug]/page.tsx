import type { Metadata } from "next";
import { ClientMessages } from "@/components/i18n/ClientMessages";
import { ChampionDetail, championMetadata, championStaticParams } from "./champion-detail";

// Built once per deploy and served from cache: this route never reads the
// session (champion-detail.tsx). Languages outside PRERENDERED_LOCALES render
// on first visit; unknown params still 404 through the page's own notFound().
export const dynamicParams = true;

export const generateStaticParams = championStaticParams;

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  return championMetadata(await params);
}

export default async function ChampionPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  return (
    <ClientMessages scope="champion">
      <ChampionDetail locale={locale} slug={slug} session={false} />
    </ClientMessages>
  );
}
