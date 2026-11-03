import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { EntityFrame } from "@/components/entities/EntityFrame";
import { ComboRounds } from "@/components/guides/ComboRounds";
import { ComboStats } from "@/components/guides/ComboStats";
import { GuideVideo } from "@/components/guides/GuideVideo";
import { RoleAugmentTable } from "@/components/guides/RoleAugmentTable";
import { readAugmentsFile, readChampionsFile } from "@/lib/data/read-public-file";
import { localizedName, type LocalizedNameRecord } from "@/lib/i18n/localized-name";
import type { Block, Inline } from "@/lib/guides/markdown";

type Entity = LocalizedNameRecord & { slug: string; icon?: string | null; augmentId?: string | null };
type Entities = { augments: Map<string, Entity>; champions: Map<string, Entity> };

export async function loadGuideEntities(): Promise<Entities> {
  const [{ augments }, { champions }] = await Promise.all([
    readAugmentsFile<{ augments: Entity[] }>(),
    readChampionsFile<{ champions: Entity[] }>(),
  ]);
  return {
    augments: new Map(augments.map((a) => [a.slug, a])),
    champions: new Map(champions.map((c) => [c.slug, c])),
  };
}

/** Inline text; `plain` (headings) writes entities as names without icons or links. */
function renderInline(parts: readonly Inline[], entities: Entities, locale: string, plain = false): ReactNode[] {
  return parts.map((part, i) => {
    switch (part.kind) {
      case "text":
        return part.text;
      case "strong":
        return (
          <strong key={i} className="font-semibold text-[var(--color-text-primary)]">
            {part.text}
          </strong>
        );
      case "link":
        return part.href.startsWith("/") ? (
          <Link key={i} href={part.href} className="text-[var(--color-neon-primary)] underline-offset-2 hover:underline">
            {part.text}
          </Link>
        ) : (
          <a key={i} href={part.href} target="_blank" rel="noopener noreferrer" className="text-[var(--color-neon-primary)] underline-offset-2 hover:underline">
            {part.text}
          </a>
        );
      case "augment":
      case "champion": {
        const entity = (part.kind === "augment" ? entities.augments : entities.champions).get(part.slug);
        if (!entity) return part.slug;
        const name = localizedName(entity, locale);
        if (plain) return name;
        return (
          <Link
            key={i}
            href={`/${part.kind === "augment" ? "augments" : "champions"}/${part.slug}`}
            className="inline-flex items-baseline gap-1.5 font-semibold text-[var(--color-text-primary)] underline decoration-[var(--color-border-default)] underline-offset-[3px] hover:decoration-[var(--color-neon-primary)]"
          >
            <EntityFrame src={entity.icon} name={name} grade={null} size={20} decorative className="translate-y-[3px]" />
            {name}
          </Link>
        );
      }
    }
  });
}

/** A guide's text: the blocks parsed from its Markdown, with entity links and live tables. */
export async function GuideBody({ blocks, locale }: { blocks: readonly Block[]; locale: string }) {
  const entities = await loadGuideEntities();
  const inline = (parts: readonly Inline[], plain = false) => renderInline(parts, entities, locale, plain);
  return (
    <div className="flex max-w-[72ch] flex-col gap-5 text-[16.5px] leading-[1.7] text-[var(--color-text-secondary)]">
      {blocks.map((block, i) => {
        switch (block.kind) {
          case "heading":
            return block.level === 2 ? (
              <h2 key={i} id={block.id} className="bc-h2 mt-6 scroll-mt-24">
                {inline(block.content, true)}
              </h2>
            ) : (
              <h3 key={i} id={block.id} className="mt-2 scroll-mt-24 font-display text-[22px] font-extrabold uppercase leading-tight text-[var(--color-text-primary)]">
                {inline(block.content, true)}
              </h3>
            );
          case "paragraph":
            return <p key={i}>{inline(block.content)}</p>;
          case "note":
            return (
              <p key={i} className="border-l-2 border-[var(--color-neon-primary)] bg-[var(--color-bg-card)] px-4 py-3 text-[14.5px] leading-normal">
                {inline(block.content)}
              </p>
            );
          case "list": {
            const items = block.items.map((item, j) => <li key={j}>{inline(item)}</li>);
            return block.ordered ? (
              <ol key={i} className="flex list-decimal flex-col gap-2 pl-6">{items}</ol>
            ) : (
              <ul key={i} className="flex list-disc flex-col gap-2 pl-6">{items}</ul>
            );
          }
          case "table":
            return (
              <div key={i} className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[14.5px] leading-snug">
                  <thead>
                    <tr className="bc-row">
                      {block.header.map((cell, j) => (
                        <th key={j} className="bc-label px-3 py-2">{inline(cell)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, j) => (
                      <tr key={j} className="bc-row">
                        {row.map((cell, k) => (
                          <td key={k} className="px-3 py-2.5">{inline(cell)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case "embed":
            if (block.name === "role-augments") {
              const [role, which] = block.args;
              return <RoleAugmentTable key={i} role={role} which={which === "worst" ? "worst" : "best"} locale={locale} augments={entities.augments} />;
            }
            if (block.name === "combo-rounds") {
              const [champion, augment] = block.args;
              return (
                <ComboRounds
                  key={i}
                  champion={entities.champions.get(champion)}
                  augment={entities.augments.get(augment)}
                  augments={entities.augments}
                  locale={locale}
                />
              );
            }
            if (block.name === "combo") {
              const [champion, augment] = block.args;
              return <ComboStats key={i} champion={entities.champions.get(champion)} augment={entities.augments.get(augment)} locale={locale} />;
            }
            if (block.name === "video") {
              const [id, start, end] = block.args;
              return <GuideVideo key={i} id={id} start={start} end={end} />;
            }
            return null;
        }
      })}
    </div>
  );
}
