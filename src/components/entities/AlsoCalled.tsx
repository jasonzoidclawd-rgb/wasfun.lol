import { getTranslations } from "next-intl/server";
import { shownAliases, type AliasEntityKind } from "@/lib/aliases/entity-aliases";
import { loadEntityAliases } from "@/lib/aliases/load-aliases";

/**
 * "Also called …" under an entity's name: the other names players know it by
 * in this language (public/data/aliases). Renders nothing when there are none.
 */
export async function AlsoCalled({ kind, entityKey, locale }: { kind: AliasEntityKind; entityKey: string; locale: string }) {
  const names = shownAliases(loadEntityAliases(locale)[kind][entityKey]);
  if (names.length === 0) return null;
  const t = await getTranslations({ locale, namespace: "common" });
  return (
    <p className="mt-1.5 text-[13px] font-medium leading-[1.4] text-[var(--color-text-muted)]">
      {t("alsoCalled", { names: names.join(" · ") })}
    </p>
  );
}
