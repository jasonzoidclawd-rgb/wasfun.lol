import { useLocale } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Delta } from "@/components/ui/broadcast";
import { EntityFrame } from "@/components/entities/EntityFrame";
import { formatDecimal } from "@/lib/i18n/format-decimal";

export type PodiumChampion = {
  slug: string;
  name: string;
  icon: string;
  rank: number;
  roles: string;
  winRate: number | null;
  delta: number | null;
};

/** S+ card (Broadcast): big rank watermark, icon, name, roles, WR with change, and a plan link. */
export function PodiumCard({
  c,
  openPlan,
  deltaTitle,
  gradeLabel,
  wrLabel,
}: {
  c: PodiumChampion;
  openPlan: string;
  /** the translated bc.wr label */
  wrLabel: string;
  deltaTitle?: string;
  gradeLabel?: string;
}) {
  const locale = useLocale();
  return (
    <div className="bc-card bc-card-hover flex flex-col">
      <Link href={`/champions/${c.slug}`} className="relative flex flex-1 flex-col gap-3.5 overflow-hidden px-4 pb-3 pt-4 text-left">
        <span aria-hidden="true" className="absolute right-3.5 top-2.5 font-display text-[54px] font-extrabold leading-none text-[#2a2537]">
          {c.rank}
        </span>
        <EntityFrame src={c.icon} name={c.name} grade="S+" label={gradeLabel} size={60} />
        <span className="relative block">
          <span className="block font-display text-[21px] font-bold uppercase leading-[1.05] text-[var(--color-text-primary)]">{c.name}</span>
          <span className="mt-[5px] block text-[13px] font-medium leading-[1.3] text-[var(--color-text-muted)]">{c.roles}</span>
        </span>
        {c.winRate != null && (
          <span className="flex flex-col items-start gap-1.5">
            <span className="flex items-baseline gap-1">
              <span className="font-display text-4xl font-extrabold leading-none text-[var(--color-text-primary)]">{formatDecimal(c.winRate, 1, locale)}</span>
              <span className="font-display text-[13px] font-bold uppercase leading-none tracking-[.08em] text-[var(--color-text-muted)]">% {wrLabel}</span>
            </span>
            <span className="block min-h-4">
              <Delta value={c.delta} className="text-base" title={deltaTitle} />
            </span>
          </span>
        )}
      </Link>
      <Link
        href={`/champions/${c.slug}/plan`}
        className="flex h-[38px] items-center justify-center border-t border-[var(--color-border-default)] font-display text-sm font-bold uppercase leading-none tracking-[.1em] text-[var(--color-neon-primary)] hover:bg-[var(--color-bg-card-hover)] hover:text-white"
      >
        {openPlan}
      </Link>
    </div>
  );
}
