import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { V3AdSlot } from "@/components/ads/V3AdSlot";
import { formatPatchDate } from "@/lib/patch-notes/chrome";
import { buildPatchDigest, patchChangeState } from "@/lib/patch-notes/digest";
import {
  lookupPatchEntity,
  patchEntityName,
  type PatchEntityIndex,
} from "@/lib/patch-notes/entity-index";
import { patchDetailRoute } from "@/lib/patch-notes/routes";
import type { PatchNote, PatchNotesData } from "@/lib/types";
import { PatchCard } from "./PatchCard";
import { PatchEntityIcon } from "./PatchEntityIcon";

export interface RemovedPatchAugment {
  slug: string;
  name: string;
  rarity: string;
  icon?: string;
  name_zh_TW?: string;
  name_zh_CN?: string;
  name_ja?: string;
  name_ko?: string;
  availability?: { status?: string };
  flags?: {
    lifecycle?: string;
    lifecycle_patch?: string;
    lifecycle_event?: string;
  };
}

/**
 * The Patch destination body (prototype "Patch"): the live patch's counts,
 * its change list, the next patch's PBE preview, then the patch history,
 * each at full width.
 */
export async function PatchNotesView({
  data,
  locale,
  removedAugments,
  entities = null,
  mayhem = null,
  preview = null,
  hotfixEventCount = 0,
}: {
  data: PatchNotesData;
  locale: string;
  removedAugments: RemovedPatchAugment[];
  entities?: PatchEntityIndex | null;
  /** The mode's own facts (Headliners, Riot's augment lists), ahead of the file diff. */
  mayhem?: ReactNode;
  /** The PBE preview card, rendered at the top of the rail. */
  preview?: ReactNode;
  hotfixEventCount?: number;
}) {
  const t = await getTranslations("patchNotes");

  if (!data.patches.length) {
    return (
      <div className="bc-card p-8 text-center text-[var(--color-text-muted)]">
        {t("noData")}
      </div>
    );
  }

  const [current, ...history] = data.patches;

  return (
    <div className="space-y-10">
      {mayhem}
      <PatchSummary patch={current} hotfixEventCount={hotfixEventCount} />
      {/* One column: the live patch's changes at full width, then the next patch's PBE preview, then history.
          A 360px rail beside the changes squeezed the preview into an unreadable strip. */}
      <div className="min-w-0 space-y-12">
        {/* PatchSummary above already names this patch's state. */}
        <PatchCard patch={current} locale={locale} entities={entities} explainEmpty={false} />
        {preview}
        <RemovedAugments augments={removedAugments} locale={locale} entities={entities} />
        <PatchHistory patches={history} locale={locale} />
        {/* Under 1024px only, as before this layout: it closes the page there. */}
        <V3AdSlot slot="patch-notes-end" variant="box" className="mx-auto lg:hidden" />
      </div>
    </div>
  );
}

async function PatchSummary({
  patch,
  hotfixEventCount,
}: {
  patch: PatchNote;
  hotfixEventCount: number;
}) {
  const t = await getTranslations("patchNotes");
  const state = patchChangeState(patch);
  const digest = buildPatchDigest(patch, hotfixEventCount);

  // Counting requires evidence that the count was measured. Without it the
  // strip says so instead of printing zeroes that read as a verdict.
  if (state === "unavailable" || !digest || !patch.summary) {
    return (
      <section className="bc-card border-l-2 border-l-[var(--color-wr-mid)] px-5 py-4">
        <h2 className="font-display text-[16px] font-bold uppercase tracking-[.06em] text-[var(--color-wr-mid)]">
          {t("diffUnavailableTitle")}
        </h2>
        <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
          {t("diffUnavailableBody")}
        </p>
      </section>
    );
  }

  if (state === "no-changes") {
    return (
      <section className="bc-card px-5 py-4">
        <h2 className="font-display text-[16px] font-bold uppercase tracking-[.06em] text-[var(--color-text-primary)]">
          {t("diffNoChangesTitle")}
        </h2>
        <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
          {t("diffNoChangesBody")}
        </p>
      </section>
    );
  }

  const summary = patch.summary;
  // Zero cells for what this patch did not touch add nothing; the total and
  // the three entity counts always show, added/removed/hotfixes only when set.
  const cells = [
    ["summaryTotal", summary.totalChanges, true],
    ["summaryAugments", summary.byEntityType.augment ?? 0, true],
    ["summaryChampions", summary.byEntityType.champion ?? 0, true],
    ["summaryItems", summary.byEntityType.item ?? 0, true],
    ["summaryAdded", digest.added, digest.added > 0],
    ["summaryRemoved", digest.removed, digest.removed > 0],
    ["summaryHotfixes", digest.hotfixes, digest.hotfixes > 0],
  ] as const;

  return (
    <section aria-label={t("summaryLabel")} className="bc-stats">
      {cells
        .filter(([, , show]) => show)
        .map(([key, value]) => (
          <div key={key} className="min-w-[44%] flex-1 px-5 py-4 sm:min-w-[140px]">
            <div className="font-display tabular text-[40px] font-extrabold leading-none text-[var(--color-text-primary)]">
              {value}
            </div>
            <div className="bc-label mt-2">{t(key)}</div>
          </div>
        ))}
    </section>
  );
}

async function PatchHistory({ patches, locale }: { patches: PatchNote[]; locale: string }) {
  const t = await getTranslations("patchNotes");
  if (!patches.length) return null;

  return (
    <section aria-labelledby="patch-history" className="bc-card">
      <h2 id="patch-history" className="bc-label border-b border-[var(--color-border-default)] px-5 py-4 text-[13px]">
        {t("historyTitle")}
      </h2>
      <ul className="grid sm:grid-cols-2 lg:grid-cols-4">
        {patches.map((patch) => {
          const state = patchChangeState(patch);
          return (
            <li key={patch.version} className="bc-row last:border-b-0 sm:border-r sm:border-[var(--color-border-default)]">
              <Link
                href={patchDetailRoute(patch.version)}
                className="group flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-[var(--color-bg-card-hover)]"
              >
                <span>
                  <span className="bc-name text-[17px] group-hover:text-[var(--color-neon-primary)]">
                    {t("patchLabel", { patch: patch.version })}
                  </span>
                  {patch.released ? (
                    <span className="mt-1 block text-[12.5px] text-[var(--color-text-muted)]">
                      {formatPatchDate(patch.released, locale)}
                    </span>
                  ) : null}
                </span>
                <span className="font-display tabular text-right text-[14px] font-bold text-[var(--color-text-secondary)]">
                  {state === "changes"
                    ? t("historyChanges", { count: patch.summary?.totalChanges ?? 0 })
                    : state === "no-changes"
                      ? t("historyNoChanges")
                      : t("historyUnmeasured")}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

async function RemovedAugments({
  augments,
  locale,
  entities,
}: {
  augments: RemovedPatchAugment[];
  locale: string;
  entities: PatchEntityIndex | null;
}) {
  const t = await getTranslations("patchNotes");
  if (!augments.length) return null;

  return (
    <details className="group bc-card">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 [&::-webkit-details-marker]:hidden">
        <span>
          <span className="font-display block text-[18px] font-bold uppercase tracking-[.03em] text-[var(--color-text-primary)]">
            {t("removedTitle")}
          </span>
          <span className="mt-1 block text-[13px] text-[var(--color-text-muted)]">
            {t("removedSubtitle", { count: augments.length })}
          </span>
        </span>
        <span aria-hidden="true" className="font-display text-[20px] text-[var(--color-text-muted)] transition-transform group-open:rotate-45">
          +
        </span>
      </summary>
      <ul className="grid border-t border-[var(--color-border-default)] sm:grid-cols-2">
        {augments.slice(0, 64).map((augment) => {
          const info = lookupPatchEntity(entities, { type: "augment", slug: augment.slug });
          const name = patchEntityName(info ?? augment, undefined, augment.name, locale);
          const status = augment.availability?.status ?? "unknown";
          return (
            <li key={augment.slug} className="bc-row flex items-center gap-3 px-5 py-2.5">
              <PatchEntityIcon
                type="augment"
                info={info ?? { name: augment.name, icon: augment.icon, rarity: augment.rarity }}
                name={name}
                rarityLabel={t(`hotfix.rarities.${(["silver", "gold", "prismatic"].includes(augment.rarity) ? augment.rarity : "silver") as "silver"}`)}
                retired
                size={28}
              />
              <span className="min-w-0">
                <Link
                  href={`/augments/${augment.slug}`}
                  className="block truncate text-[14px] font-medium text-[var(--color-text-primary)] hover:text-[var(--color-neon-primary)]"
                >
                  {name}
                </Link>
                <span
                  className={`block text-[12px] ${
                    status === "disabled" ? "text-[var(--color-wr-mid)]" : "text-[var(--color-text-muted)]"
                  }`}
                >
                  {t(`availability_${status}` as never)}
                  {/* Only an observed transition carries a date. */}
                  {augment.flags?.lifecycle_patch ? ` · ${augment.flags.lifecycle_patch}` : ""}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
