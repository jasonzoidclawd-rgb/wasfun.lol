import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { EntityFrame } from "@/components/entities/EntityFrame";
import { Delta } from "@/components/ui/broadcast";
import { readChampionsFile } from "@/lib/data/read-public-file";
import { localizedName, type LocalizedNameRecord } from "@/lib/i18n/localized-name";
import { loadRoleAugments } from "@/lib/guides/role-augments";
import { formatDecimal } from "@/lib/i18n/format-decimal";

const ROLES = new Set(["assassin", "fighter", "mage", "marksman", "support", "tank"]);

type Augment = LocalizedNameRecord & { slug: string; icon?: string | null; augmentId?: string | null };

/**
 * A guide's live table of augments for one champion class (`{{role-augments:marksman:best}}`):
 * pooled win rate, the gap to the class's own win rate, and how many of its
 * champions count. Renders a short note instead while the statistics are off.
 */
export async function RoleAugmentTable({
  role,
  which,
  locale,
  augments,
}: {
  role: string;
  which: "best" | "worst";
  locale: string;
  augments: Map<string, Augment>;
}) {
  if (!ROLES.has(role)) return null;
  const t = await getTranslations("guides");
  const tf = await getTranslations("tierList.filters");
  const { champions } = await readChampionsFile<{ champions: { slug: string; tags: string[] }[] }>();
  const data = loadRoleAugments(champions.filter((c) => c.tags.includes(role)).map((c) => c.slug));
  if (!data.available) {
    return <p className="bc-card px-4 py-3 text-[14.5px] leading-normal text-[var(--color-text-muted)]">{t("tableUnavailable")}</p>;
  }
  const byId = new Map([...augments.values()].flatMap((a) => (a.augmentId ? [[a.augmentId, a] as const] : [])));
  const rows = (which === "best" ? data.best : data.worst).flatMap((row) => {
    const augment = byId.get(row.augmentId);
    return augment ? [{ ...row, augment, name: localizedName(augment, locale) }] : [];
  });
  return (
    <figure className="flex flex-col gap-2">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-[14.5px] leading-snug">
          <thead>
            <tr className="bc-row">
              <th className="bc-label w-8 px-2 py-2 text-right">#</th>
              <th className="bc-label px-3 py-2">{t("tableAugment")}</th>
              <th className="bc-label px-3 py-2 text-right">{t("tableWinRate")}</th>
              <th className="bc-label px-3 py-2 text-right">{t("tableVsClass")}</th>
              <th className="bc-label px-3 py-2 text-right">{t("tableChampions")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={row.augmentId} className="bc-row">
                <td className="px-2 py-2 text-right font-display text-[14px] font-bold tabular text-[var(--color-text-muted)]">{i + 1}</td>
                <td className="px-3 py-2">
                  <Link href={`/augments/${row.augment.slug}`} className="flex items-center gap-2.5 font-semibold text-[var(--color-text-primary)] hover:text-[var(--color-neon-primary)]">
                    <EntityFrame src={row.augment.icon} name={row.name} grade={null} size={28} decorative />
                    {row.name}
                  </Link>
                </td>
                <td className="px-3 py-2 text-right font-display text-[17px] font-extrabold tabular text-[var(--color-text-primary)]">
                  {formatDecimal(row.wr, 1, locale)}
                  <span className="text-xs text-[var(--color-text-muted)]">%</span>
                </td>
                <td className="px-3 py-2 text-right">
                  <Delta value={row.lift} className="text-[13px]" />
                </td>
                <td className="px-3 py-2 text-right font-display text-[14px] font-bold tabular text-[var(--color-text-secondary)]">{row.champions}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <figcaption className="text-[12.5px] leading-normal text-[var(--color-text-muted)]">
        {t("tableCaption", { role: tf(role), wr: formatDecimal(data.baseline, 1, locale), count: data.roleChampions })}
      </figcaption>
    </figure>
  );
}
