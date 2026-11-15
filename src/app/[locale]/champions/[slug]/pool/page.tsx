import type { Metadata } from "next";
import { ClientMessages } from "@/components/i18n/ClientMessages";
import { ChampionDetail, championMetadata } from "../champion-detail";

// The champion page with the visitor's session: a member sees the pool
// construction. Rendered per request, so it stays out of the index and names
// the public page as canonical (champion-detail.tsx).
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  return { ...(await championMetadata(await params)), robots: { index: false, follow: true } };
}

export default async function ChampionPoolPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  return (
    <ClientMessages scope="champion">
      <ChampionDetail locale={locale} slug={slug} session />
    </ClientMessages>
  );
}
