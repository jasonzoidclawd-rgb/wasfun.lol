import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import {
  lookupPatchEntity,
  patchEntityName,
  refLookup,
  type PatchEntityIndex,
} from "@/lib/patch-notes/entity-index";
import { patchChangeState } from "@/lib/patch-notes/digest";
import {
  normalizeChangeKind,
  normalizePatchObjectType,
} from "@/lib/patch-notes/labels";
import {
  patchNoteAnchor,
  patchNoteSectionAnchor,
} from "@/lib/patch-notes/seo";
import { patchLocaleChain } from "@/i18n/locales";
import { patchDetailRoute } from "@/lib/patch-notes/routes";
import { fileChangeKey } from "@/lib/patch-notes/file-change";
import { pickMetricText } from "@/lib/patch-notes/locale-text";
import { formatPbeValue } from "@/lib/patch-notes/pbe";
import type {
  PatchChange,
  PatchEntityRef,
  PatchLocale,
  PatchNote,
  PatchSection,
} from "@/lib/types";
import { ChangeBadge } from "./ChangeBadge";
import { EnglishOnly } from "./EnglishOnly";
import { MetricValueDiff, metricLabelText } from "./MetricDiff";
import { PatchEntityIcon } from "./PatchEntityIcon";

type DataLocale = PatchLocale;

function pickLocaleText(
  field: PatchChange["text"] | PatchChange["subject"],
  chain: DataLocale[],
): string {
  for (const loc of chain) {
    const v = field[loc];
    if (v) return v;
  }
  return field.en ?? "";
}

/**
 * One patch's change list in the Broadcast shell: an anchor strip of its
 * sections, then one row per change with the entity's art, a kind chip and
 * each field written as before → after.
 */
export async function PatchCard({
  patch,
  locale,
  entities = null,
  linkTitle = true,
  explainEmpty = true,
}: {
  patch: PatchNote;
  locale: string;
  /** Catalog icons and localized names; rows fall back to their own names. */
  entities?: PatchEntityIndex | null;
  linkTitle?: boolean;
  /** Off where a summary card above the list already explains the empty body. */
  explainEmpty?: boolean;
}) {
  const t = await getTranslations("patchNotes");
  const chain = patchLocaleChain(locale) as DataLocale[];
  const sections = patch.sections.filter((section) => section.changes.length > 0);

  return (
    <article id={patchNoteAnchor(patch.version)} className="min-w-0">
      {sections.length > 0 || linkTitle ? (
        <div className="bc-tabs items-end justify-between">
          <nav aria-label={t("sectionsNav")} className="flex flex-wrap gap-x-6">
            {sections.map((section) => (
              <a
                key={section.id}
                href={`#${patchNoteSectionAnchor(patch.version, section.id)}`}
                className="bc-tab inline-flex items-center gap-2"
              >
                {sectionTitle(section, t)}
                <span className="tabular text-[var(--color-text-dim)]">{section.changes.length}</span>
              </a>
            ))}
          </nav>
          {linkTitle ? (
            <Link
              href={patchDetailRoute(patch.version)}
              className="bc-link inline-flex h-11 items-center text-[13px]"
            >
              {t("permalink", { patch: patch.version })}
            </Link>
          ) : null}
        </div>
      ) : null}

      {explainEmpty && patch.sections.length === 0 ? (
        <p className="mt-5 text-sm text-[var(--color-text-muted)]">
          {/* An empty body means one of two different things. Say which. */}
          {patchChangeState(patch) === "no-changes"
            ? t("diffNoChangesBody")
            : t("diffUnavailableBody")}
        </p>
      ) : null}

      {sections.map((section, idx) => (
        <Section
          key={`${section.id}-${idx}`}
          patchVersion={patch.version}
          section={section}
          chain={chain}
          locale={locale}
          entities={entities}
        />
      ))}
    </article>
  );
}

function sectionTitle(
  section: PatchSection,
  t: Awaited<ReturnType<typeof getTranslations<"patchNotes">>>,
): string {
  return typeof section.id === "string" && section.id in SECTION_KEYS
    ? t(`sections.${section.id as SectionKey}`)
    : section.title;
}

async function Section({
  patchVersion,
  section,
  chain,
  locale,
  entities,
}: {
  patchVersion: string;
  section: PatchSection;
  chain: DataLocale[];
  locale: string;
  entities: PatchEntityIndex | null;
}) {
  const t = await getTranslations("patchNotes");

  return (
    <section id={patchNoteSectionAnchor(patchVersion, section.id)} className="scroll-mt-24 pt-9">
      <div className="flex items-baseline gap-3 border-b border-[var(--color-border-default)] pb-3">
        <h3 className="font-display text-[22px] font-extrabold uppercase leading-none tracking-[.02em] text-[var(--color-text-primary)]">
          {sectionTitle(section, t)}
        </h3>
        <span className="font-display tabular text-[15px] font-bold text-[var(--color-text-muted)]">
          {section.changes.length}
        </span>
      </div>
      <ul>
        {section.changes.map((change, idx) => (
          <ChangeRow key={idx} change={change} chain={chain} locale={locale} entities={entities} />
        ))}
      </ul>
    </section>
  );
}

const SECTION_KEYS = {
  highlights: true,
  general: true,
  new_items: true,
  augments: true,
  champions: true,
  bugfixes: true,
} as const;

type SectionKey = keyof typeof SECTION_KEYS;

async function ChangeRow({
  change,
  chain,
  locale,
  entities,
}: {
  change: PatchChange;
  chain: DataLocale[];
  locale: string;
  entities: PatchEntityIndex | null;
}) {
  const t = await getTranslations("patchNotes");
  const normalizedKind = normalizeChangeKind(change.kind);
  const kindLabel = t(`kinds.${normalizedKind}`);
  const targets = change.targets ?? [];
  const [primary, ...otherTargets] = targets;
  const related = [...otherTargets, ...(change.relatedEntities ?? [])];
  const metrics = change.metrics ?? [];
  const engineRefs = change.impact?.engineRefs ?? [];
  const typeLabel = (type: string) => t(`objectTypes.${normalizePatchObjectType(type)}`);

  const info = primary ? lookupPatchEntity(entities, refLookup(primary)) : null;
  const subject = pickLocaleText(change.subject, chain);
  const name = primary
    ? patchEntityName(info, primary.names, primary.name, locale)
    : subject;
  const fileKey = fileChangeKey(change);
  const text = fileKey ? t(fileKey) : formatPbeValue(pickLocaleText(change.text, chain));
  const rarity = info?.rarity ?? primary?.rarity;

  return (
    <li className="bc-row grid grid-cols-[40px_minmax(0,1fr)] gap-x-4 py-4">
      <div className="pt-0.5">
        <PatchEntityIcon
          type={primary?.type ?? "unknown"}
          info={info ?? (rarity ? { name, rarity } : null)}
          name={name || "?"}
          rarityLabel={rarity ? t(`hotfix.rarities.${rarity as "silver" | "gold" | "prismatic"}`) : undefined}
          retired={normalizedKind === "removed"}
        />
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {primary?.href && primary.known ? (
            <Link href={primary.href} className="bc-name hover:text-[var(--color-neon-primary)]">
              {name}
            </Link>
          ) : (
            <span className="bc-name">{name}</span>
          )}
          <ChangeBadge kind={change.kind} label={kindLabel} />
          {change.isHotfix ? <ChangeBadge kind="hotfix" label={t("hotfixBadge")} /> : null}
          {change.landedFromPbe ? (
            <span className="bc-label text-[11px] text-[var(--color-neon-primary)]">{t("landedFromPbe")}</span>
          ) : null}
          {change.riotNotes ? (
            <span className="bc-label text-[11px] text-[var(--color-neon-primary)]">
              {t(change.riotNotes === "bugfix" ? "riotBugfixOnly" : "riotNotListed")}
            </span>
          ) : null}
          {change.detail ? (
            <span className="text-[13px] text-[var(--color-text-muted)]">{change.detail}</span>
          ) : null}
        </div>

        {metrics.length ? (
          <dl className="mt-2.5 grid gap-x-5 gap-y-2 sm:grid-cols-[minmax(120px,190px)_minmax(0,1fr)]">
            {metrics.map((metric) => {
              const shown = pickMetricText(metric, chain);
              const diff = <MetricValueDiff locale={locale} before={shown.before} after={shown.after} />;
              return (
                <div key={`${metric.label}-${metric.before}-${metric.after}`} className="contents">
                  <dt className="bc-label pt-[3px] leading-[1.35] normal-case tracking-[.06em]">
                    {metricLabelText(metric.label, t)}
                  </dt>
                  <dd className="min-w-0 break-words">
                    {shown.language === "english-only" ? (
                      <EnglishOnly label={t("textEnglishOnly")} locale={locale}>
                        {diff}
                      </EnglishOnly>
                    ) : (
                      diff
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        ) : text ? (
          <p className="mt-2 text-[14px] leading-[1.55] text-[var(--color-text-secondary)]">{text}</p>
        ) : null}

        {related.length || engineRefs.length ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {related.slice(0, 6).map((entity) => (
              <EntityChip
                key={`rel-${entity.type}-${entity.slug}`}
                entity={entity}
                locale={locale}
                entities={entities}
                typeLabel={typeLabel}
              />
            ))}
            {engineRefs.length ? (
              <span className="border border-[var(--color-wr-mid)]/40 px-2 py-0.5 text-[12px] text-[var(--color-wr-mid)]">
                {t("modelImpact", { count: engineRefs.length })}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}

function EntityChip({
  entity,
  locale,
  entities,
  typeLabel,
}: {
  entity: PatchEntityRef;
  locale: string;
  entities: PatchEntityIndex | null;
  typeLabel: (type: string) => string;
}) {
  const info = lookupPatchEntity(entities, refLookup(entity));
  const name = patchEntityName(info, entity.names, entity.name, locale);
  const label = `${typeLabel(entity.type)}: ${name}`;
  const rarity = info?.rarity ?? entity.rarity;
  // An entity tag: its art (augments in their chrome rarity ring) before the name.
  const className =
    "inline-flex min-h-8 items-center gap-1.5 border border-[var(--color-border-hover)] py-1 pl-1 pr-2 text-[12.5px] text-[var(--color-text-secondary)]";
  const content = (
    <>
      <span aria-hidden="true">
        <PatchEntityIcon type={entity.type} info={info ?? (rarity ? { name, rarity } : null)} name={name || "?"} size={20} />
      </span>
      {label}
    </>
  );

  if (entity.href && entity.known) {
    return (
      <Link href={entity.href} className={`${className} hover:border-[var(--color-neon-primary)] hover:text-[var(--color-text-primary)]`}>
        {content}
      </Link>
    );
  }

  return <span className={className}>{content}</span>;
}
