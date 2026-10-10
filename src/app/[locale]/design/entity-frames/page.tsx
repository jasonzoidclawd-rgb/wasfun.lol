import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { AugmentIcon } from "@/components/augments/AugmentIcon";
import { EntityFrame, frameGrade, type FrameGrade, type FrameVariant } from "@/components/entities/EntityFrame";
import { readAugmentsFile, readChampionsFile, readItemsFile } from "@/lib/data/read-public-file";
import { localizedName, type LocalizedNameRecord } from "@/lib/i18n/localized-name";

// TEMPORARY design preview for the owner's pick of a champion/item frame
// treatment. Not linked anywhere, not indexed; deleted once one is chosen.
export const metadata: Metadata = { title: "Entity frames (preview)", robots: { index: false, follow: false } };

type Champ = LocalizedNameRecord & { slug: string; icon: string; tier?: string; rank?: number; win_rate?: number | null; tags?: string[] };
type Item = LocalizedNameRecord & { id: number; icon?: string };
type Aug = LocalizedNameRecord & { slug: string; icon: string; rarity: string; availability?: { status?: string } };

const VARIANTS: { key: FrameVariant; letter: string; title: string; line: string }[] = [
  { key: "chrome", letter: "A", title: "Grade chrome", line: "The augment ring, recolored by grade. S+ and S spin slowly with a sheen; A and B are still metal; C is a plain gray edge." },
  { key: "tab", letter: "B", title: "Frame + letter", line: "A flat frame in the grade color with the tier letter in the corner. No motion; the letter keeps it readable without color." },
  { key: "bar", letter: "C", title: "Glow bar", line: "Art stays unframed; a grade-colored bar along the bottom edge with a soft glow. Only S+ shimmers." },
];

const GRADES: FrameGrade[] = ["S+", "S", "A", "B", "C"];
// Items carry no strength grade yet: these letters only show the look.
const ITEM_EXAMPLES: { id: number; grade: FrameGrade }[] = [
  { id: 3084, grade: "S+" },
  { id: 3089, grade: "S" },
  { id: 6653, grade: "A" },
  { id: 3068, grade: "B" },
  { id: 3047, grade: "C" },
];

export default async function EntityFramesPreview({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [{ champions }, { items }, { augments }] = await Promise.all([
    readChampionsFile<{ champions: Champ[] }>(),
    readItemsFile<{ items: Item[] }>(),
    readAugmentsFile<{ augments: Aug[] }>(),
  ]);
  const byRank = [...champions].sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));
  const perTier = GRADES.map((g) => byRank.find((c) => frameGrade(c.tier) === g)).filter((c): c is Champ => !!c);
  const rows = [byRank[0], byRank.find((c) => frameGrade(c.tier) === "A"), byRank.find((c) => frameGrade(c.tier) === "C")].filter(
    (c): c is Champ => !!c,
  );
  const exampleItems = ITEM_EXAMPLES.map((e) => ({ ...e, item: items.find((i) => i.id === e.id) })).filter((e) => e.item);
  const live = augments.filter((a) => a.availability?.status === "confirmed_live");
  const refAugs = (["prismatic", "gold", "silver"] as const).map((r) => live.find((a) => a.rarity === r)).filter((a): a is Aug => !!a);
  const top = byRank[0];
  const gradeLabel = (g: FrameGrade) => `Tier ${g}`;

  return (
    <div className="pb-[72px] pt-[clamp(32px,5vw,52px)]">
      <div className="bc-kicker">Design preview · not linked from the site</div>
      <h1 className="bc-h1">Entity frames</h1>
      <p className="mt-3.5 max-w-[640px] text-[15.5px] leading-normal text-[var(--color-text-secondary)]">
        Champions and items framed by strength grade, the way augments wear their rarity ring. Three treatments below, each shown in
        the places it would appear. Colors follow the champion tier badges, so the long tail of C stays quiet.
      </p>

      <section className="mt-8 flex flex-wrap items-center gap-4 border-y border-[var(--color-border-default)] py-4">
        <span className="bc-label">Augments today</span>
        {refAugs.map((a) => (
          <span key={a.slug} className="flex items-center gap-2.5">
            <AugmentIcon src={a.icon} name={localizedName(a, locale)} rarity={a.rarity} label={a.rarity} size={40} />
            <span className="text-[13px] font-medium text-[var(--color-text-secondary)]">{localizedName(a, locale)}</span>
          </span>
        ))}
      </section>

      {VARIANTS.map((v) => (
        <section key={v.key} className="border-b border-[var(--color-border-default)] py-10" aria-labelledby={`opt-${v.key}`}>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
            <span className="font-display text-[44px] font-extrabold leading-none text-[var(--color-neon-primary)]">{v.letter}</span>
            <h2 id={`opt-${v.key}`} className="bc-h2">{v.title}</h2>
          </div>
          <p className="mt-2 max-w-[640px] text-[14.5px] leading-normal text-[var(--color-text-secondary)]">{v.line}</p>

          <div className="mt-7 flex flex-wrap gap-x-14 gap-y-10">
            <div className="min-w-0">
              <div className="bc-label mb-3">Champion header</div>
              {top && (
                <div className="flex items-end gap-4">
                  <EntityFrame src={top.icon} name={localizedName(top, locale)} grade={frameGrade(top.tier)} label={gradeLabel(frameGrade(top.tier))} variant={v.key} size={104} />
                  <span className="font-display text-[40px] font-extrabold uppercase leading-[.9] text-[var(--color-text-primary)]">
                    {localizedName(top, locale)}
                  </span>
                </div>
              )}
            </div>

            <div className="min-w-0">
              <div className="bc-label mb-3">One champion per tier</div>
              <div className="flex flex-wrap gap-4">
                {perTier.map((c) => (
                  <div key={c.slug} className="flex w-[64px] flex-col items-center gap-2">
                    <EntityFrame src={c.icon} name={localizedName(c, locale)} grade={frameGrade(c.tier)} label={gradeLabel(frameGrade(c.tier))} variant={v.key} size={56} />
                    <span className="font-display text-[13px] font-bold leading-none text-[var(--color-text-muted)]">{frameGrade(c.tier)}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="min-w-0">
              <div className="bc-label mb-3">Items (example grades)</div>
              <div className="flex flex-wrap gap-4">
                {exampleItems.map(({ item, grade }) => (
                  <div key={item!.id} className="flex w-[52px] flex-col items-center gap-2">
                    <EntityFrame src={item!.icon} name={localizedName(item!, locale)} grade={grade} label={gradeLabel(grade)} variant={v.key} size={44} />
                    <span className="font-display text-[13px] font-bold leading-none text-[var(--color-text-muted)]">{grade}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-9 grid gap-x-14 gap-y-8 [grid-template-columns:repeat(auto-fill,minmax(min(440px,100%),1fr))]">
            <div className="min-w-0">
              <div className="bc-label mb-1">Tier list rows</div>
              {rows.map((c) => (
                <div key={c.slug} className="bc-row grid min-h-[58px] grid-cols-[36px_36px_minmax(0,1fr)_auto] items-center gap-x-3">
                  <span className="text-right font-display text-lg font-bold leading-none text-[var(--color-text-muted)]">{c.rank}</span>
                  <EntityFrame src={c.icon} name={localizedName(c, locale)} grade={frameGrade(c.tier)} label={gradeLabel(frameGrade(c.tier))} variant={v.key} size={36} />
                  <span className="bc-name truncate">{localizedName(c, locale)}</span>
                  {c.win_rate != null && (
                    <span className="font-display text-[22px] font-bold leading-none text-[var(--color-text-primary)] tabular">
                      {c.win_rate.toFixed(1)}
                      <span className="text-[13px] text-[var(--color-text-muted)]">%</span>
                    </span>
                  )}
                </div>
              ))}
            </div>

            <div className="min-w-0">
              <div className="bc-label mb-3">Tags in a patch note or plan</div>
              <div className="flex flex-wrap gap-2">
                {perTier.slice(0, 3).map((c) => (
                  <span key={c.slug} className="inline-flex min-h-8 items-center gap-1.5 border border-[var(--color-border-hover)] py-1 pl-1 pr-2 text-[12.5px] text-[var(--color-text-secondary)]">
                    <EntityFrame src={c.icon} name={localizedName(c, locale)} grade={frameGrade(c.tier)} label={gradeLabel(frameGrade(c.tier))} variant={v.key} size={20} />
                    {localizedName(c, locale)}
                  </span>
                ))}
                {exampleItems.slice(1, 3).map(({ item, grade }) => (
                  <span key={item!.id} className="inline-flex min-h-8 items-center gap-1.5 border border-[var(--color-border-hover)] py-1 pl-1 pr-2 text-[12.5px] text-[var(--color-text-secondary)]">
                    <EntityFrame src={item!.icon} name={localizedName(item!, locale)} grade={grade} label={gradeLabel(grade)} variant={v.key} size={20} />
                    {localizedName(item!, locale)}
                  </span>
                ))}
                {refAugs.slice(0, 2).map((a) => (
                  <span key={a.slug} className="inline-flex min-h-8 items-center gap-1.5 border border-[var(--color-border-hover)] py-1 pl-1 pr-2 text-[12.5px] text-[var(--color-text-secondary)]">
                    <AugmentIcon src={a.icon} name={localizedName(a, locale)} rarity={a.rarity} label={a.rarity} size={20} />
                    {localizedName(a, locale)}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>
      ))}
    </div>
  );
}
