import { getTranslations } from "next-intl/server";
import { shownAliasGroups, type AliasEntityKind } from "@/lib/aliases/entity-aliases";
import { loadEntityAliases } from "@/lib/aliases/load-aliases";

/**
 * "Also called …" under an entity's name: the other names players know it by
 * in this language (public/data/aliases). The other region's official name is
 * labelled as such (國服：收集者), never listed as this region's name.
 * Renders nothing when there are none.
 */
export async function AlsoCalled({ kind, entityKey, locale }: { kind: AliasEntityKind; entityKey: string; locale: string }) {
  const { names, crossRegion } = shownAliasGroups(loadEntityAliases(locale)[kind][entityKey]);
  if (names.length === 0 && crossRegion.length === 0) return null;
  const t = await getTranslations({ locale, namespace: "common" });
  const parts = [
    ...(names.length ? [t("alsoCalled", { names: names.join(" · ") })] : []),
    ...(crossRegion.length ? [t("alsoCalledCrossRegion", { names: crossRegion.join(" · ") })] : []),
  ];
  return (
    <p className="mt-1.5 flex flex-wrap gap-x-3 text-[13px] font-medium leading-[1.4] text-[var(--color-text-muted)]">
      {parts.map((part) => <span key={part}>{part}</span>)}
    </p>
  );
}
