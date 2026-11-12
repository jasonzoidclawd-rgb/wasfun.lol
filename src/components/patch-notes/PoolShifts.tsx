import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { undocumentedShifts, type PoolShifts as PoolShiftsData, type ShiftRosterRow } from "@/lib/augments/pool-shifts";
import { lookupPatchEntity, patchEntityName, type PatchEntityIndex } from "@/lib/patch-notes/entity-index";
import type { PatchMayhemNotes } from "@/lib/types";
import { ChangeBadge } from "./ChangeBadge";
import { PatchEntityIcon } from "./PatchEntityIcon";

export async function PoolShifts({
  data,
  notes,
  roster,
  entities,
  locale,
  patch,
  source,
}: {
  data: PoolShiftsData | null;
  notes: PatchMayhemNotes | null | undefined;
  roster: ShiftRosterRow[];
  entities: PatchEntityIndex | null;
  locale: string;
  patch: string;
  source: string;
}) {
  const shifts = undocumentedShifts(data, notes, roster, patch);
  if (!data || !shifts.length) return null;
  const t = await getTranslations("patchNotes");
  const groups = (["joined", "left"] as const)
    .map((direction) => ({ direction, rows: shifts.filter((shift) => shift.direction === direction) }))
    .filter((group) => group.rows.length);

  return (
    <section aria-labelledby="pool-shifts" className="bc-card">
      <header className="border-b border-[var(--color-border-default)] px-5 pb-4 pt-5">
        <h2 id="pool-shifts" className="bc-label text-[13px]">
          {t("poolShiftsTitle")}
        </h2>
        <p className="mt-2 max-w-[72ch] text-[13px] leading-[1.5] text-[var(--color-text-secondary)]">
          {t("poolShiftsNote", { source, patch: data.patch, before: data.comparedTo })}
        </p>
      </header>
      <div className="grid items-start gap-x-5 lg:grid-cols-2">
        {groups.map((group) => (
          <div key={group.direction} className="px-5 py-4">
            <h3 className="bc-label text-[12px] text-[var(--color-text-muted)]">
              {t(group.direction === "joined" ? "poolShiftJoined" : "poolShiftLeft", { count: group.rows.length })}
            </h3>
            <ul className="mt-2">
              {group.rows.map((shift) => {
                const info = lookupPatchEntity(entities, { type: "augment", slug: shift.slug });
                const name = patchEntityName(info, undefined, shift.name, locale);
                return (
                  <li key={shift.augmentId} className="bc-row flex items-center gap-3 py-2">
                    <PatchEntityIcon
                      type="augment"
                      info={info ?? { name: shift.name }}
                      name={name}
                      rarityLabel=""
                      retired={shift.direction === "left"}
                      size={28}
                    />
                    <Link
                      href={`/augments/${shift.slug}`}
                      className="min-w-0 flex-1 truncate text-[14px] font-medium text-[var(--color-text-primary)] hover:text-[var(--color-neon-primary)]"
                    >
                      {name}
                    </Link>
                    {shift.timing === "hotfix" ? (
                      <ChangeBadge kind="hotfix" label={t("hotfixBadge")} />
                    ) : (
                      <ChangeBadge kind="mechanism" label={t("stealthBadge")} />
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
