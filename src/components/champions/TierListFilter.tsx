"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";

const ROLES = ["all", "fighter", "mage", "marksman", "tank", "support", "assassin"] as const;

/**
 * The champion tier list's filter island: the name field and role tabs over
 * the groups BroadcastTierList rendered on the server. It receives markup,
 * never data: each row carries only its roles and names as data attributes,
 * and filtering shows or hides rows in place, hides emptied groups, recounts
 * the rest and shows the no-match line when nothing is left.
 */
export function TierListFilter({ header, children }: { header: ReactNode; children: ReactNode }) {
  const t = useTranslations("tierList");
  const tb = useTranslations("bc");
  const [role, setRole] = useState<(typeof ROLES)[number]>("all");
  const [q, setQ] = useState("");
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = list.current;
    if (!root) return;
    const s = q.trim().toLowerCase();
    let shown = 0;
    root.querySelectorAll<HTMLElement>("[data-filter-group]").forEach((group) => {
      let count = 0;
      group.querySelectorAll<HTMLElement>("[data-filter-row]").forEach((row) => {
        const match =
          (role === "all" || (row.dataset.roles ?? "").split(" ").includes(role)) &&
          (!s || (row.dataset.names ?? "").includes(s));
        row.hidden = !match;
        if (match) count += 1;
      });
      group.hidden = count === 0;
      const label = group.querySelector<HTMLElement>("[data-filter-count]");
      if (label) label.textContent = tb("championsCount", { count });
      shown += count;
    });
    const empty = root.querySelector<HTMLElement>("[data-filter-empty]");
    if (empty) empty.hidden = shown > 0;
    // children: a fresh server render brings fresh rows to filter.
  }, [role, q, tb, children]);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-6 pb-6 pt-[clamp(32px,5vw,52px)]">
        <div>{header}</div>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={tb("filterName")}
          aria-label={tb("filterName")}
          className="bc-input w-[260px] max-w-full"
        />
      </div>
      <div className="bc-tabs" role="group" aria-label={t("filters.all")}>
        {ROLES.map((r) => (
          <button key={r} type="button" aria-pressed={role === r} onClick={() => setRole(r)} className="bc-tab">
            {t(`filters.${r}`)}
          </button>
        ))}
      </div>
      <div ref={list}>{children}</div>
    </>
  );
}
