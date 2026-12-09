import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import {
  lookupPatchEntity,
  patchEntityName,
  type PatchEntityIndex,
} from "@/lib/patch-notes/entity-index";
import { describeFreshness } from "@/lib/patch-notes/freshness";
import { pbePatchVersion } from "@/lib/patch-notes/pbe";
import { patchLocaleChain } from "@/i18n/locales";
import type { PatchLocale } from "@/lib/types";
import { ChangeBadge } from "./ChangeBadge";
import { ChangeBody } from "./ChangeBody";
import { EnglishOnly } from "./EnglishOnly";
import { MetricValueDiff } from "./MetricDiff";
import { OtherModeItems } from "./PatchCard";
import { PatchEntityIcon } from "./PatchEntityIcon";

type PreviewEvent = {
  entity_type: "augment" | "champion" | "item";
  canonical_id: string;
  slug: string;
  names: Record<string, string>;
  change_kind: string;
  fields_changed: string[];
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  detected_at: string;
  known?: boolean;
  href?: string;
  /** CommunityDragon art for an augment the live catalog does not have yet. */
  icon?: string;
};

export type PbePreviewData = {
  status?: "fresh" | "stale" | "unavailable" | "not_yet_confirmed";
  source_patch_label?: string;
  observed_at?: string;
  events?: PreviewEvent[];
  /** Item rows left out because the Mayhem shop does not sell them. */
  otherModeItems?: number;
};

const TYPE_ORDER: Record<string, number> = { augment: 0, champion: 1, item: 2 };
const KIND_ORDER: Record<string, number> = { added: 0, removed: 1 };
const RARITIES = new Set(["silver", "gold", "prismatic"]);

function previewKind(changeKind: string): "added" | "removed" | "changed" {
  return changeKind === "added" || changeKind === "removed" ? changeKind : "changed";
}

/**
 * What the next patch changes, read from the PBE before it ships: augments
 * first (new ones on top), then champions and items. Never live scoring data.
 */
export async function PbePreview({
  data,
  locale,
  entities = null,
}: {
  data: PbePreviewData | null;
  locale: string;
  entities?: PatchEntityIndex | null;
}) {
  const t = await getTranslations("patchNotes");
  const freshness = describeFreshness(data?.status, data?.observed_at);
  const events = [...(data?.events ?? [])].sort(
    (a, b) =>
      (TYPE_ORDER[a.entity_type] ?? 9) - (TYPE_ORDER[b.entity_type] ?? 9) ||
      (KIND_ORDER[a.change_kind] ?? 9) - (KIND_ORDER[b.change_kind] ?? 9) ||
      (a.names.en ?? a.slug).localeCompare(b.names.en ?? b.slug),
  );
  const version = pbePatchVersion(data?.source_patch_label);
  const count = (kind: "added" | "removed" | "changed") =>
    events.filter((event) => previewKind(event.change_kind) === kind).length;

  return (
    <section id="pbe" aria-labelledby="pbe-title" className="bc-card scroll-mt-24">
      <header className="border-b border-[var(--color-border-default)] px-5 pb-4 pt-5 md:px-7">
        <div className="bc-kicker text-[12px]">{t("pbeKicker")}</div>
        <h2 id="pbe-title" className="bc-h2 mt-2 text-[30px]">
          {version ? t("pbeTitleVersion", { patch: version }) : t("pbeTitle")}
        </h2>
        <p className="mt-2 text-[13.5px] leading-normal text-[var(--color-text-muted)]">{t("pbeSubtitle")}</p>
        <p className="mt-3 flex items-center gap-2 text-[12.5px] font-medium text-[var(--color-text-secondary)]">
          <span
            aria-hidden="true"
            className={`h-[7px] w-[7px] flex-none rounded-full ${
              freshness.state === "today" || freshness.state === "days"
                ? "bg-[var(--color-wr-high)]"
                : "bg-[var(--color-wr-mid)]"
            }`}
          />
          {freshness.state === "today"
            ? t("pbeCheckedToday")
            : freshness.state === "days"
              ? t("freshnessDays", { days: freshness.days ?? 0 })
              : freshness.state === "stale"
                ? t("freshnessStale")
                : t("freshnessUnavailable")}
        </p>
      </header>

      {freshness.state === "unavailable" ? (
        <p className="px-5 py-5 text-sm text-[var(--color-text-muted)]">{t("pbeUnavailable")}</p>
      ) : (
        <>
          {freshness.state === "stale" ? (
            <p className="border-b border-[var(--color-wr-mid)]/25 bg-[var(--color-wr-mid)]/[0.06] px-5 py-3 text-[13px] text-[var(--color-wr-mid)]">
              {t("pbeStale")}
            </p>
          ) : null}
          {events.length ? (
            <div className="bc-stats border-x-0">
              {(["added", "removed", "changed"] as const).map((kind) => (
                <div key={kind} className="min-w-[30%] flex-1 px-4 py-3">
                  <div className="font-display tabular text-[26px] font-extrabold leading-none text-[var(--color-text-primary)]">
                    {count(kind)}
                  </div>
                  <div className="bc-label mt-1.5 text-[11px]">{t(`pbeCount_${kind}`)}</div>
                </div>
              ))}
            </div>
          ) : null}
          {!events.length ? (
            <p className="px-5 py-5 text-sm text-[var(--color-text-muted)]">{t("pbeNoChanges")}</p>
          ) : (
            // Two columns from desktop up: a full-width card, never a narrow rail.
            <ul className="grid gap-x-10 px-5 md:px-7 lg:grid-cols-2">
              {events.map((event) => (
                <PreviewRow
                  key={`${event.entity_type}-${event.canonical_id}-${event.fields_changed.join("-")}`}
                  event={event}
                  locale={locale}
                  entities={entities}
                  t={t}
                />
              ))}
            </ul>
          )}
          {data?.otherModeItems ? (
            <div className="px-5 pb-5 md:px-7">
              <OtherModeItems count={data.otherModeItems} />
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

function PreviewRow({
  event,
  locale,
  entities,
  t,
}: {
  event: PreviewEvent;
  locale: string;
  entities: PatchEntityIndex | null;
  t: Awaited<ReturnType<typeof getTranslations<"patchNotes">>>;
}) {
  const info = lookupPatchEntity(entities, {
    type: event.entity_type,
    slug: event.slug,
    name: event.names.en,
    href: event.href,
    canonicalId: event.canonical_id,
  });
  const name = patchEntityName(info, event.names, event.names.en ?? event.slug, locale);
  const kind = previewKind(event.change_kind);
  const rawRarity = info?.rarity ?? event.after.rarity ?? event.before.rarity;
  const rarity = typeof rawRarity === "string" && RARITIES.has(rawRarity) ? rawRarity : undefined;
  // An augment only on the PBE has no catalog row yet: its own CommunityDragon art stands in.
  const art = info?.icon || !(info || rarity || event.icon) ? info : { ...info, name, rarity, icon: event.icon };
  const fields = kind === "changed" ? event.fields_changed : [];
  // Preview text exists in English only: another language's page folds it away.
  const readsEnglish = patchLocaleChain(locale)[0] === "en";
  return (
    <li className="bc-row grid grid-cols-[32px_minmax(0,1fr)] gap-x-3 py-3.5 last:border-b-0">
      <div className="pt-0.5">
        <PatchEntityIcon
          type={event.entity_type}
          info={art}
          name={name}
          rarityLabel={rarity ? t(`hotfix.rarities.${rarity as "silver" | "gold" | "prismatic"}`) : undefined}
          retired={kind === "removed"}
          size={32}
        />
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          {event.href && event.known ? (
            <Link href={event.href} className="bc-name text-[16px] hover:text-[var(--color-neon-primary)]">
              {name}
            </Link>
          ) : (
            <span className="bc-name text-[16px]">{name}</span>
          )}
          <ChangeBadge kind={kind} label={t(`kinds.${kind}`)} />
          <span className="bc-label text-[10.5px]">{t(`objectTypes.${event.entity_type}`)}</span>
        </div>
        {fields.length ? (
          <div className="mt-2">
            <ChangeBody
              type={event.entity_type}
              augmentId={event.entity_type === "augment" ? event.canonical_id : undefined}
              championSlug={event.entity_type === "champion" ? event.slug : undefined}
              metrics={fields.map((field) => ({ label: field, before: event.before[field], after: event.after[field] }))}
              locale={locale}
              chain={patchLocaleChain(locale) as PatchLocale[]}
              // The in-game tooltip files are the live patch: the side before the PBE change.
              side="before"
              compact
            />
          </div>
        ) : kind === "added" && typeof event.after.tooltip === "string" && event.after.tooltip ? (
          <p className="mt-1.5 text-[13px] leading-normal text-[var(--color-text-secondary)]">
            {readsEnglish ? (
              <MetricValueDiff locale={locale} before="" after={event.after.tooltip} />
            ) : (
              <EnglishOnly label={t("showEnglishText")} locale={locale}>
                <MetricValueDiff locale={locale} before="" after={event.after.tooltip} />
              </EnglishOnly>
            )}
          </p>
        ) : kind === "added" && event.entity_type === "augment" ? (
          <p className="mt-1.5 text-[13px] leading-normal text-[var(--color-text-muted)]">{t("effectTextPending")}</p>
        ) : null}
      </div>
    </li>
  );
}
