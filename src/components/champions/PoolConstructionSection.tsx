import { AugmentIcon } from "@/components/augments/AugmentIcon";
import { AugmentMeta } from "@/components/augments/AugmentMeta";
import type { AugmentTagMeta } from "@/lib/augments/tag-meta";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { Link } from "@/i18n/navigation";
import { Tooltip } from "@/components/ui/Tooltip";

export type PoolLayer = {
  key: string;
  label: string;
  detail: string;
  kept: number;
  removed: number;
};

export type PoolProfileChip = {
  label: string;
  value: string;
};

export type PoolRaritySummary = {
  key: "silver" | "gold" | "prismatic";
  label: string;
  count: number;
};

export type TailoredHighlight = {
  aug: {
    slug: string;
    name: string;
    icon: string;
    rarity: "silver" | "gold" | "prismatic";
    description?: string;
    wikiDescription?: string;
    kit_tags?: string[];
  };
  score: number;
  /** letter, WR and PR across all champions; undefined with the kill switch off */
  meta?: AugmentTagMeta | null;
};

type GateCopy = {
  title: string;
  description: string;
  signIn: string;
};

type PoolConstructionSectionProps = {
  title: string;
  subtitle: string;
  rarityTitle: string;
  filterTitle: string;
  highlightsTitle: string;
  keptLabel: (count: number) => string;
  removedLabel: (count: number) => string;
  profileChips: PoolProfileChip[];
  raritySummary: PoolRaritySummary[];
  layers: PoolLayer[];
  highlights: TailoredHighlight[];
  totalAugments: number;
  gated?: boolean;
  signInUrl?: string;
  signInNextPath?: string;
  gateCopy?: GateCopy;
};

const RARITY_FILL: Record<PoolRaritySummary["key"], string> = {
  prismatic: "bg-[var(--color-rarity-prismatic)]",
  gold:      "bg-[var(--color-rarity-gold)]",
  silver:    "bg-[var(--color-rarity-silver)]",
};

function scoreColor(score: number) {
  if (score >= 80) return "text-[var(--color-accent-strong)]";
  if (score >= 70) return "text-[var(--color-wr-mid)]";
  if (score >= 60) return "text-[var(--color-wr-high)]";
  return "text-[var(--color-text-secondary)]";
}

/** One stacked bar: the pool's silver / gold / prismatic split, with counts. */
function RarityMix({ title, raritySummary }: { title: string; raritySummary: PoolRaritySummary[] }) {
  const total = raritySummary.reduce((n, r) => n + r.count, 0);
  return (
    <div>
      <h3 className="bc-label">{title}</h3>
      <div className="mt-3 flex h-2.5 w-full gap-px overflow-hidden bg-[var(--color-border-default)]" aria-hidden="true">
        {raritySummary.map((r) => (
          <span key={r.key} className={RARITY_FILL[r.key]} style={{ width: `${total ? (r.count / total) * 100 : 0}%` }} />
        ))}
      </div>
      <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
        {raritySummary.map((r) => (
          <div key={r.key} className="flex items-center gap-2">
            <span aria-hidden="true" className={`h-2.5 w-2.5 ${RARITY_FILL[r.key]}`} />
            <dt className="text-[14px] font-medium text-[var(--color-text-secondary)]">{r.label}</dt>
            <dd className="font-display text-[18px] font-extrabold leading-none text-[var(--color-text-primary)] tabular">{r.count}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function PoolConstructionSection({
  title,
  subtitle,
  rarityTitle,
  filterTitle,
  highlightsTitle,
  keptLabel,
  removedLabel,
  profileChips,
  raritySummary,
  layers,
  highlights,
  totalAugments,
  gated = false,
  signInUrl = "/account",
  signInNextPath,
  gateCopy,
}: PoolConstructionSectionProps) {
  const rarityLabel = (key: string) => raritySummary.find((r) => r.key === key)?.label ?? key;
  return (
    <section aria-labelledby="champion-pool" className="border-t border-[var(--color-border-default)] py-10">
      <h2 id="champion-pool" className="bc-h2">{title}</h2>
      <p className="mt-2 max-w-[68ch] text-[14.5px] leading-[1.5] text-[var(--color-text-muted)]">{subtitle}</p>

      {/* Profile: the kit facts the pool gates read */}
      <dl className="bc-stats mt-6 grid grid-cols-2 md:grid-cols-4">
        {profileChips.map((chip) => (
          <div key={chip.label} className="min-w-0 px-4 py-3">
            <dt className="bc-label truncate">{chip.label}</dt>
            <dd className="mt-2 break-words font-display text-[18px] font-bold uppercase leading-[1.15] text-[var(--color-text-primary)]">
              {chip.value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-8 grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="flex flex-col gap-8">
          <RarityMix title={rarityTitle} raritySummary={raritySummary} />

          <div>
            <h3 className="bc-label">{filterTitle}</h3>
            <ol className="mt-3 border-t border-[var(--color-border-hover)]">
              {layers.map((layer, i) => (
                <li key={layer.key} className="grid grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-x-3 border-b border-[var(--color-border-row)] py-2.5">
                  <span className="font-display text-[14px] font-bold leading-none text-[var(--color-text-dim)] tabular">{i + 1}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-[14.5px] font-semibold leading-tight text-[var(--color-text-primary)]">{layer.label}</span>
                    <span className="mt-1 block truncate text-[12.5px] leading-tight text-[var(--color-text-muted)]">{layer.detail}</span>
                    {!gated && (
                      <span className="mt-2 block h-[3px] bg-[var(--color-border-default)]" aria-hidden="true">
                        <span
                          className="block h-full bg-[var(--color-neon-primary)]"
                          style={{ width: `${totalAugments > 0 ? (layer.kept / totalAugments) * 100 : 0}%` }}
                        />
                      </span>
                    )}
                  </span>
                  {gated ? (
                    <span aria-hidden="true" className="font-display text-[15px] font-bold leading-none tracking-[.2em] text-[var(--color-text-dim)]">
                      ···
                    </span>
                  ) : (
                    <span className="text-right">
                      <span className="block font-display text-[15px] font-bold leading-none text-[var(--color-text-primary)] tabular">
                        {keptLabel(layer.kept)}
                      </span>
                      {layer.removed > 0 && (
                        <span className="mt-1 block text-[12px] leading-none text-[var(--color-wr-low)] tabular">{removedLabel(layer.removed)}</span>
                      )}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </div>
        </div>

        {gated ? (
          <div className="flex flex-col items-start justify-center gap-3 border border-[var(--color-border-hover)] bg-[var(--color-bg-card)] p-6 sm:p-8">
            <svg className="h-6 w-6 text-[var(--color-neon-primary)]" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
            </svg>
            {gateCopy && (
              <>
                <p className="font-display text-[24px] font-extrabold uppercase leading-[1.05] text-[var(--color-text-primary)]">{gateCopy.title}</p>
                <p className="max-w-[46ch] text-[14.5px] leading-[1.5] text-[var(--color-text-secondary)]">{gateCopy.description}</p>
                <div className="mt-2">
                  {signInNextPath ? (
                    <GoogleSignInButton
                      next={signInNextPath}
                      label={gateCopy.signIn}
                      size="medium"
                      deferScript
                    />
                  ) : (
                    <Link href={signInUrl} className="bc-btn bc-btn-primary">
                      {gateCopy.signIn}
                    </Link>
                  )}
                </div>
              </>
            )}
          </div>
        ) : (
          highlights.length > 0 && (
            <div>
              <h3 className="bc-label">{highlightsTitle}</h3>
              <ol className="mt-3 border-t border-[var(--color-border-hover)]">
                {highlights.map(({ aug, score, meta }) => (
                  <li key={aug.slug} className="border-b border-[var(--color-border-row)]">
                    <Tooltip content={aug.wikiDescription ?? aug.description}>
                      <Link href={`/augments/${aug.slug}`} className="grid min-h-14 grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-x-3 py-2 hover:bg-[var(--color-bg-card)]">
                        <AugmentIcon src={aug.icon} name={aug.name} rarity={aug.rarity} label={rarityLabel(aug.rarity)} size={36} />
                        <span className="min-w-0">
                          <span className="block truncate font-display text-[17px] font-bold uppercase leading-[1.1] text-[var(--color-text-primary)]">{aug.name}</span>
                          <AugmentMeta meta={meta} className="mt-1" />
                          {(aug.kit_tags ?? []).length > 0 && (
                            <span className="mt-0.5 block truncate text-[12.5px] text-[var(--color-text-muted)]">{(aug.kit_tags ?? []).join(" · ")}</span>
                          )}
                        </span>
                        <span className={`font-display text-[22px] font-extrabold leading-none tabular ${scoreColor(score)}`}>{Math.round(score)}</span>
                      </Link>
                    </Tooltip>
                  </li>
                ))}
              </ol>
            </div>
          )
        )}
      </div>
    </section>
  );
}
