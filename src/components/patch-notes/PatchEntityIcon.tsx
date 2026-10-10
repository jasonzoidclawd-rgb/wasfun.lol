import { AugmentIcon } from "@/components/augments/AugmentIcon";
import type { PatchEntityInfo } from "@/lib/patch-notes/entity-index";

/**
 * Square art for a patch row: augments keep their rarity ring, champions and
 * items show their Riot art, anything else an initial tile.
 */
export function PatchEntityIcon({
  type,
  info,
  name,
  rarityLabel,
  retired = false,
  size = 40,
}: {
  type: string;
  info: PatchEntityInfo | null;
  name: string;
  rarityLabel?: string;
  retired?: boolean;
  size?: number;
}) {
  if (type === "augment") {
    return (
      <AugmentIcon
        src={info?.icon}
        name={name}
        rarity={info?.rarity ?? "silver"}
        label={rarityLabel ?? ""}
        retired={retired}
        size={size}
      />
    );
  }
  if (info?.icon) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={info.icon}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        className={`block flex-none border border-[var(--color-border-hover)] bg-[#1f1b2a] object-cover ${retired ? "opacity-50 grayscale" : ""}`}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="font-display flex flex-none items-center justify-center border border-[var(--color-border-hover)] bg-[var(--color-bg-elevated)] font-extrabold text-[var(--color-text-muted)]"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
    >
      {(name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}
