"use client";

import { useEntityAliases } from "@/lib/aliases/use-aliases";
import { aliasMatches } from "@/lib/aliases/entity-aliases";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { EntityFrame, frameGrade } from "@/components/entities/EntityFrame";
import { LAST_CHAMPION_KEY } from "./PickScreen";

export function PickChooser({ champions }: { champions: { slug: string; name: string; icon: string | null; tier?: string | null }[] }) {
  const t = useTranslations("pick");
  const tb = useTranslations("bc");
  const router = useRouter();
  const [query, setQuery] = useState("");
  const aliases = useEntityAliases(query.trim() !== "");

  useEffect(() => {
    // Pick opens on the remembered champion.
    try {
      const last = localStorage.getItem(LAST_CHAMPION_KEY);
      if (last && champions.some((c) => c.slug === last) && !new URLSearchParams(location.search).has("change")) {
        router.replace(`/pick/${last}`);
      }
    } catch {
      // no storage: stay on the chooser
    }
  }, [champions, router]);

  const gradeLabel = (tier?: string | null) => {
    const grade = frameGrade(tier);
    return grade ? tb("tierGrade", { grade }) : undefined;
  };
  const q = query.trim().toLowerCase();
  const shown = q ? champions.filter((c) => c.name.toLowerCase().includes(q) || c.slug.includes(q) || aliasMatches(aliases.champions[c.slug], q)) : champions;
  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <h1 className="text-2xl font-bold">{t("chooseTitle")}</h1>
      <p className="mt-1 text-[var(--color-text-secondary)]">{t("chooseLead")}</p>
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("searchPlaceholder")}
        aria-label={t("searchPlaceholder")}
        className="mt-4 min-h-11 w-full rounded-lg border border-[var(--color-border-hover)] bg-[var(--color-bg-card)] px-3"
      />
      <ul className="mt-4 grid grid-cols-[repeat(4,minmax(0,1fr))] gap-2 sm:grid-cols-[repeat(6,minmax(0,1fr))] lg:grid-cols-[repeat(8,minmax(0,1fr))]" role="list">
        {shown.map((c) => (
          <li key={c.slug} className="min-w-0">
            <Link href={`/pick/${c.slug}`} className="flex min-h-[88px] flex-col items-center gap-1 rounded-xl p-1.5 text-center">
              <EntityFrame
                src={c.icon}
                name={c.name}
                grade={frameGrade(c.tier)}
                label={gradeLabel(c.tier)}
                size={48}
              />
              <span className="text-[11px] leading-tight">{c.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
