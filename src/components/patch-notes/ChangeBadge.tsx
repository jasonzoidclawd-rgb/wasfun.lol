import { normalizeChangeKind } from "@/lib/patch-notes/labels";
import type { ChangeKind } from "@/lib/types";

// Broadcast chips: square, condensed caps, one tint per meaning. Violet is the
// neutral "changed"; green / red only for what entered or left the game.
const STYLES: Record<ChangeKind, string> = {
  buffed: "border-[var(--color-wr-high)]/45 text-[var(--color-wr-high)]",
  nerfed: "border-[var(--color-accent-god)]/50 text-[var(--color-accent-god)]",
  changed: "border-[var(--color-neon-primary)]/45 text-[var(--color-neon-primary)]",
  mechanism: "border-[var(--color-wr-mid)]/45 text-[var(--color-wr-mid)]",
  added: "border-[var(--color-wr-high)]/45 bg-[var(--color-wr-high)]/10 text-[var(--color-wr-high)]",
  removed: "border-[var(--color-accent-god)]/50 bg-[var(--color-accent-god)]/10 text-[var(--color-accent-god)]",
  fixed: "border-[var(--color-border-hover)] text-[var(--color-text-secondary)]",
  hotfix: "border-[var(--color-wr-mid)]/45 bg-[var(--color-wr-mid)]/10 text-[var(--color-wr-mid)]",
};

export function ChangeBadge({ kind, label }: { kind: ChangeKind | string; label: string }) {
  const style = STYLES[normalizeChangeKind(kind)];

  return (
    <span
      className={`font-display inline-flex h-[22px] shrink-0 items-center border px-2 text-[12px] font-bold uppercase leading-none tracking-[.1em] ${style}`}
    >
      {label}
    </span>
  );
}
