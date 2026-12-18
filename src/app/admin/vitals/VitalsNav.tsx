"use client";

import { useEffect, useState } from "react";
import type { SectionAlertLevel } from "@/lib/vitals/overview";
import styles from "./vitals.module.css";

export type NavGroup = {
  label: string;
  items: ReadonlyArray<{
    id: string;
    label: string;
    alert?: SectionAlertLevel;
  }>;
};

export function VitalsNav({
  groups,
  days,
  country,
  basePath = "/admin/vitals",
  label,
  rangeLabel,
  dayLabels,
}: {
  groups: ReadonlyArray<NavGroup>;
  days: string;
  country?: string;
  basePath?: string;
  label: string;
  rangeLabel: string;
  /** Link text per range, worked out on the server: a function cannot cross into a client component. */
  dayLabels: Readonly<Record<"7" | "30" | "90", string>>;
}) {
  const allIds = groups.flatMap((group) => group.items.map((item) => item.id));
  const idKey = allIds.join(",");
  const [activeId, setActiveId] = useState<string>(allIds[0] ?? "live");

  useEffect(() => {
    const ids = idKey ? idKey.split(",") : [];
    const targets = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    if (!targets.length || typeof IntersectionObserver === "undefined") return;

    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        const first = ids.find((id) => visible.has(id));
        if (first) setActiveId(first);
      },
      { rootMargin: "-15% 0px -65% 0px", threshold: 0 },
    );
    for (const target of targets) observer.observe(target);
    return () => observer.disconnect();
  }, [idKey]);

  return (
    <div className={styles.stickyBar}>
      <nav className={styles.sections} aria-label={label}>
        {groups.map((group) => (
          <div key={group.label} className={styles.navGroup}>
            <span>{group.label}</span>
            {group.items.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                aria-current={activeId === item.id ? "location" : undefined}
                onClick={() => setActiveId(item.id)}
              >
                {item.label}
                {item.alert && (
                  <span
                    className={styles.navAlert}
                    data-alert={item.alert}
                    aria-label={item.alert === "error" ? "Needs attention" : "Warning"}
                  />
                )}
              </a>
            ))}
          </div>
        ))}
      </nav>
      <nav className={styles.navRanges} aria-label={`${rangeLabel} quick switch`}>
        {(["7", "30", "90"] as const).map((d) => (
          <a
            key={d}
            href={`${basePath}?range=${d}${country ? `&country=${country}` : ""}`}
            aria-current={d === days ? "page" : undefined}
          >
            {dayLabels[d]}
          </a>
        ))}
      </nav>
    </div>
  );
}
