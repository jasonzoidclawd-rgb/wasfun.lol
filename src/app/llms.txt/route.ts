import { readFile } from "fs/promises";
import path from "path";
import { getTranslations } from "next-intl/server";
import { describeCatalogSource } from "@/lib/data/stats-provider-shared";
import { buildLlmsTxt } from "@/lib/seo/llms-txt";

// Built once per deploy from the public catalog, like the sitemap.
export const dynamic = "force-static";

async function readPublic<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(path.join(process.cwd(), "public", "data", file), "utf-8")) as T;
  } catch {
    return null;
  }
}

type Named = { slug: string; name: string };

export async function GET() {
  const [meta, champions, augments, t] = await Promise.all([
    readPublic<{ patch?: string; scraped_at?: string; source?: string }>("meta.json"),
    readPublic<{ champions?: Named[] }>("champions.json"),
    readPublic<{ augments?: (Named & { availability?: { status?: string } })[] }>("augments.json"),
    getTranslations({ locale: "en", namespace: "footer" }),
  ]);
  const provider = describeCatalogSource(meta?.source);

  const body = buildLlmsTxt({
    patch: meta?.patch,
    refreshedAt: meta?.scraped_at,
    statsProvider: provider.id === "unknown" ? undefined : `${provider.name} (${provider.url})`,
    champions: champions?.champions ?? [],
    augments: (augments?.augments ?? []).filter((augment) => augment.availability?.status === "confirmed_live"),
    riotDisclaimer: t("riotDisclaimer"),
  });

  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
