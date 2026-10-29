import { Link } from "@/i18n/navigation";
import { EntityFrame } from "@/components/entities/EntityFrame";
import type { StatKey, WikiPart } from "@/lib/augments/wiki-entities";

/** One colour per stat, after the game's tooltip colours (attack damage orange, magic blue, health green...). */
const STAT_COLOR: Record<StatKey, string> = {
  ad: "#f5a04a", ap: "#9a8cff", health: "#5ad27a", armor: "#e9c46a", mr: "#b98cf2", as: "#f2d24b", ms: "#e7e3ee", ah: "#c7b8ff",
  crit: "#f47272", lifesteal: "#e8714f", omnivamp: "#ef6fae", hsp: "#5fe0c8", range: "#d8bd8e", lethality: "#f28c4a", armorpen: "#f28c4a",
  magicpen: "#8f97ff", mana: "#62a8f7", true: "#f4f2f7", physical: "#f5a04a", magic: "#62a8f7", onhit: "#f6cf6a", shield: "#dfe4ee",
  summoner: "#aab4ff", tenacity: "#a3adbd",
};

/**
 * Augment effect text with the entities the LoL Wiki marks: stats tinted with
 * a small diamond, and champions, items and other augments as links with
 * their art. `selfHref` is the page's own augment, left as plain text.
 */
export function WikiText({ parts, selfHref }: { parts: WikiPart[]; selfHref?: string }) {
  return (
    <>
      {parts.map((p, i) => {
        if (p.kind === "text") return p.value;
        if (p.kind === "stat") {
          const color = STAT_COLOR[p.stat];
          return (
            <span key={i} data-stat={p.stat} className="font-semibold" style={{ color }}>
              <span aria-hidden="true" className="mr-[.22em] inline-block h-[.42em] w-[.42em] rotate-45 align-[.14em]" style={{ background: color }} />
              {p.value}
            </span>
          );
        }
        if (p.link.href === selfHref) return <span key={i} className="font-semibold text-[var(--color-text-primary)]">{p.value}</span>;
        return (
          <Link
            key={i}
            href={p.link.href}
            data-track="augment_internal_link"
            className="font-semibold text-[var(--color-text-primary)] underline decoration-[var(--color-border-hover)] decoration-1 underline-offset-[3px] hover:decoration-[var(--color-neon-primary)]"
          >
            {/* .ent is a block; the wrapper keeps the art inline with the sentence. */}
            <span className="mr-[.25em] inline-block align-[-.3em]">
              <EntityFrame src={p.link.icon} name={p.value} grade={null} size={20} decorative />
            </span>
            {p.value}
          </Link>
        );
      })}
    </>
  );
}
