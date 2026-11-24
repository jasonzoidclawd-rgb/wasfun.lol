"use client";

import { useSyncExternalStore } from "react";
import { Link } from "@/i18n/navigation";
import { EntityFrame, frameGrade } from "@/components/entities/EntityFrame";
import { RECENT_CHAMPIONS_KEY, readRecentChampions } from "@/lib/recent-champions";

export type HeroChampion = { slug: string; name: string; icon: string; tier?: string | null };

function subscribe(onChange: () => void) {
  const handler = (e: StorageEvent) => e.key === RECENT_CHAMPIONS_KEY && onChange();
  window.addEventListener("storage", handler);
  return () => window.removeEventListener("storage", handler);
}

/** Opens the header search as if ⌘K / Ctrl K was pressed. */
function openHeaderSearch() {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, metaKey: true, bubbles: true }));
}

/** Home hero actions: the search trigger, Browse tiers, and recent champions. */
export function HomeHeroActions({
  champions,
  labels,
}: {
  champions: HeroChampion[];
  labels: { search: string; browse: string; recent: string; augments: string; tierList: string };
}) {
  const recentKey = useSyncExternalStore(subscribe, () => readRecentChampions().join(","), () => "");
  const bySlug = new Map(champions.map((c) => [c.slug, c]));
  const recent = recentKey ? recentKey.split(",").map((s) => bySlug.get(s)).filter((c): c is HeroChampion => !!c) : [];

  return (
    <>
      <div className="mt-[26px] flex flex-wrap gap-2.5">
        <button
          type="button"
          onClick={openHeaderSearch}
          className="flex h-14 max-w-[520px] flex-[1_1_300px] cursor-text items-center justify-between gap-4 border border-[var(--color-border-hover)] bg-[var(--color-bg-card)] px-[18px] text-[17px] font-medium text-[var(--color-text-muted)] hover:border-[var(--color-neon-primary)]"
        >
          <span>{labels.search}</span>
          <span aria-hidden="true" className="border border-[var(--color-border-hover)] px-1.5 py-1 font-mono text-[11px] font-semibold leading-none">
            ⌘K
          </span>
        </button>
        <Link href="/champions" className="bc-btn bc-btn-ghost h-14 px-6 text-[17px]">
          {labels.browse}
        </Link>
      </div>
      {/* The two pages most searches mean ("augment list", "tier list"), one click from the first screen. */}
      <div className="mt-2.5 flex flex-wrap gap-2.5">
        <Link href="/augments" className="bc-btn bc-btn-primary h-12 px-5 text-[16px]">
          {labels.augments}
        </Link>
        <Link href="/tier-list" className="bc-btn bc-btn-ghost h-12 px-5 text-[16px]">
          {labels.tierList}
        </Link>
      </div>
      {recent.length > 0 && (
        <div className="mt-[18px] flex flex-wrap items-center gap-2">
          <span className="mr-1 font-display text-[13px] font-bold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]">
            {labels.recent}
          </span>
          {recent.map((c) => (
            <Link
              key={c.slug}
              href={`/champions/${c.slug}`}
              className="flex h-[34px] items-center gap-2 border border-[var(--color-border-default)] bg-[var(--color-bg-card)] pl-1 pr-3 text-sm font-semibold text-[var(--color-text-primary)] hover:border-[var(--color-neon-primary)]"
            >
              <EntityFrame src={c.icon} name={c.name} grade={frameGrade(c.tier)} size={26} decorative />
              {c.name}
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
